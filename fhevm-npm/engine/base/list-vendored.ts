import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import type { NpmManifest, NpmManifestEntry } from '../manifest.ts';
import { bumpSelector, devOwnerOf, isUnder, previousGenerationOf } from './bump-selector.ts';
import { vendoredDigest } from './vendored-digest.ts';

/** Which vendored copies `list-vendored` prints, and how. */
export type ListVendoredOptions = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  /** Only the VENDD-03 pinned copies. */
  readonly pinned: boolean;
  /** Only the VENDD-02 local copies. */
  readonly local: boolean;
  /** One line per pinned copy with its generation, pin and digest state, in place of the copy lines. */
  readonly pins: boolean;
  /** One line per copy with its entry, the package that ships its `source`, and its reason, in place of the copy lines. */
  readonly reasons?: boolean;
};

type VendoredElement = NonNullable<NpmManifestEntry['vendored']>[number];
type PinnedSource = Exclude<VendoredElement['source'], string>;

type Copy = {
  readonly key: string;
  readonly element: VendoredElement;
  readonly destination: string;
};

/**
 * One line per VENDD-01 vendored copy of the manifest, sorted by folder: `<folder>: <local|pinned>; source …;
 * files … (local); deployed …, deployedFromOlder … (pinned, when present); owner <copy owner>; writer <command>`.
 * With `pins`, one line per pinned copy instead: `<folder>: generation <folder> (current|previous), or none; pin <repository>@<tag>
 * <commit> (no `@<tag>` without a tag); digest matches|differs|missing`, the digest of the copy on disk against its recorded one.
 * With `reasons`, one line per copy instead: `<folder>: entry <key> kind <kind>; shipped by <key> (<name>) kind <kind>, or
 * none in npm-manifest.json; reason <vendored[].reason>`, the facts VENDR-01.7 weighs the reason against.
 */
export function listVendored(options: ListVendoredOptions): readonly string[] {
  const copies = vendoredCopies(options.manifest).filter(({ element }) =>
    typeof element.source === 'string' ? !options.pinned && !options.pins : !options.local,
  );
  if (options.pins) return copies.map((copy) => pinLine(options, copy));
  if (options.reasons === true) return copies.map((copy) => reasonLine(options.manifest, copy));
  return copies.map((copy) => copyLine(options.manifest, copy));
}

function vendoredCopies(manifest: NpmManifest): readonly Copy[] {
  return Object.entries(manifest.packages)
    .flatMap(([key, entry]) =>
      (entry.vendored ?? []).map((element) => ({ key, element, destination: join(key, element.relPath) })),
    )
    .sort((left, right) => left.destination.localeCompare(right.destination));
}

function copyLine(manifest: NpmManifest, { key, element, destination }: Copy): string {
  const owner = copyOwner(manifest, key);
  const frozen = previousGenerationOf(manifest, key) !== undefined;
  const source = element.source;
  if (typeof source === 'string') {
    const files = (element.files ?? []).map((file) => {
      const renamed = element.renamed?.[file];
      return renamed === undefined ? file : `${file} (from ${renamed})`;
    });
    return [
      `${destination}: local`,
      `source ${source}`,
      `files ${files.join(', ')}`,
      `owner ${owner}`,
      ...(frozen ? [] : ['writer ./fhevm-npm-cli sync vendored --local']),
    ].join('; ');
  }

  return [
    `${destination}: pinned`,
    `source ${pinText(source)} ${source.from}`,
    ...deployedParts(element),
    `owner ${owner}`,
    ...(frozen
      ? []
      : [
          `writer ./fhevm-npm-cli bump vendored ${bumpSelector(manifest, key)} ${source.tag === undefined ? '--commit <sha>' : '--tag <tag>'}`,
        ]),
  ].join('; ');
}

function deployedParts(element: VendoredElement): readonly string[] {
  const { deployed, deployedFromOlder } = element;
  if (deployed === undefined) return [];

  const older = (deployedFromOlder ?? []).map((each) => `${each.tag} ${each.commit} ${each.files.join(' ')}`);
  return [
    `deployed ${deployed.repository}@${deployed.commit} ${deployed.from} folders ${deployed.folders.join(' ')}`,
    ...(older.length === 0 ? [] : [`deployedFromOlder ${older.join(', ')}`]),
  ];
}

function pinLine(options: ListVendoredOptions, { key, element, destination }: Copy): string {
  const source = element.source as PinnedSource;
  return [
    `${destination}: generation ${generationOf(options.manifest, key) ?? 'none'}`,
    `pin ${pinText(source)}`,
    `digest ${digestState(resolve(options.workspaceRoot, destination), source.digest)}`,
  ].join('; ');
}

function reasonLine(manifest: NpmManifest, { key, element, destination }: Copy): string {
  return [
    `${destination}: entry ${key} kind ${manifest.packages[key]?.kind ?? 'none'}`,
    `shipped by ${shipperText(manifest, element.source)}`,
    `reason ${element.reason}`,
  ].join('; ');
}

/**
 * The key of the manifest package that holds a local copy's `source` path, the deepest one. A pinned copy's source
 * is an upstream folder, which no manifest entry ships.
 */
export function shipperOf(manifest: NpmManifest, source: VendoredElement['source']): string | undefined {
  if (typeof source !== 'string') return undefined;

  return Object.entries(manifest.packages)
    .filter(([key, entry]) => entry.kind !== 'workspace-root' && entry.kind !== 'non-package' && isUnder(key, source))
    .map(([key]) => key)
    .sort((left, right) => right.length - left.length)[0];
}

/** The package that ships a copy's `source`, with its name and kind. */
function shipperText(manifest: NpmManifest, source: VendoredElement['source']): string {
  const shipper: string | undefined = shipperOf(manifest, source);
  if (shipper === undefined) return 'none in npm-manifest.json';

  const entry: NpmManifestEntry | undefined = manifest.packages[shipper];
  const name: string = entry?.name === undefined ? '' : ` (${entry.name})`;
  return `${shipper}${name} kind ${entry?.kind ?? 'none'}`;
}

function pinText(source: PinnedSource): string {
  return `${source.tag === undefined ? source.repository : `${source.repository}@${source.tag}`} ${source.commit}`;
}

/** The entry, or its TOPOD-08 dev owner when the entry is a published package (VENDD-01 copy owner). */
function copyOwner(manifest: NpmManifest, key: string): string {
  return manifest.packages[key]?.kind === 'published' ? (devOwnerOf(manifest, key) ?? key) : key;
}

/** The ND-02 generation folder that holds the entry, `current` or `previous`, if any. */
function generationOf(manifest: NpmManifest, key: string): string | undefined {
  for (const { current, previous } of Object.values(manifest.generations ?? {})) {
    if (isUnder(current, key)) return `${current} (current)`;
    if (previous !== undefined && isUnder(previous.path, key)) return `${previous.path} (previous)`;
  }
  return undefined;
}

/** `matches` when the copy on disk has the recorded VENDD-04 digest; `missing` when there is no copy or no digest. */
function digestState(folder: string, recorded: string | undefined): string {
  if (recorded === undefined || !existsSync(folder)) return 'missing';
  try {
    return vendoredDigest(folder) === recorded ? 'matches' : 'differs';
  } catch {
    return 'missing';
  }
}

/** Joins a package key and a `./` path relative to it into a key. */
function join(key: string, relPath: string): string {
  const tail = relPath.replace(/^\.\//, '');
  return key === '.' ? `./${tail}` : `${key}/${tail}`;
}
