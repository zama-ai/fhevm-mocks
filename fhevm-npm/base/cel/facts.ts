import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { type NpmManifest, isNpmPackage } from '../../manifest.ts';
import { getCachedWorkspacePlugins } from '../../plugins/config.ts';
import { type RepoRulesPlugin, mergePluginCelFacts } from '../../plugins/contract.ts';
import { normalizeRepository } from '../bump-vendored.ts';
import { isUnder } from '../bump-selector.ts';
import { NEVER_RELEASED_GENERATIONS, parseGenerationName } from '../generation-names.ts';
import { consumerModuleKinds } from '../module-kind.ts';
import type { PackageJson } from '../npm.ts';
import { loadVersions } from '../versions.ts';

/** The fields the facts add to each entry. A manifest entry that holds one throws, so none is silently shadowed. */
const DERIVED_FIELDS = [
  'packageJson',
  'generation',
  'pins',
  'devOwners',
  'installationRoot',
  'workspacesEntry',
  'npmDistributed',
  'fileLinks',
  'central',
  'generationLine',
  'moduleKinds',
  'vendoredFrom',
] as const;

/** The top-level fields the core facts add to the document; a manifest that holds one throws, as for `DERIVED_FIELDS`. */
const DERIVED_TOP_LEVEL_FIELDS = ['releaseLine', 'releaseLineNote', 'testPorts'] as const;

/**
 * The document CEL rules read as `self`: the workspace manifest, each entry with
 * - `packageJson`: its own package.json, read raw (`{}` when it has none);
 * - `generation`: the live generation key that holds it, absent outside every live generation;
 * - `pins`: its pinned copies, `relPath`, `repository` (normalized), `tag` (absent when the pin has none), `commit`, `from`;
 * - `devOwners`: the keys of the dev entries whose `publishedRelPath` is its key;
 * - `installationRoot`, for a member inside the folder of its root only: the key of its installation root, `memberOf` or `.`;
 * - `workspacesEntry`, for the same members: its key as its root's `workspaces` writes it, relative to the root,
 *   without a leading `./` (member `./hardhat/v2/plugin/pkg` of root `./hardhat/v2` is `plugin/pkg`).
 * - `npmDistributed`, for a `published` entry only: whether its `distribution` has the key `npm` (DISTD-04).
 * - `fileLinks`: each `file:` link of its package.json, in `dependencies`, `devDependencies`, `peerDependencies`,
 *   `optionalDependencies` or `overrides` (at any depth), as `field`, `name`, `spec`, and `target`: the manifest key
 *   the link resolves to, absent when no entry has that key (DISTR-03.3).
 * - `central`, for a `published` entry only: its value in `versions.json` (VERSD-01), absent when the file or the key
 *   is missing or the file cannot be read, so that a rule reading it is not decided.
 * - `generationLine`, for an entry with `generation`: that generation's line, `major.minor` of its folder name, absent
 *   for a generation that will never be released.
 * At the top level:
 * - `releaseLine`: the line of the current generations when they all name one, never-released ones left out (VERSD-05);
 * - `releaseLineNote`, when `releaseLine` is absent: why.
 * Round-tripped through JSON, so no `undefined` reaches CEL.
 */
export function celFacts(
  workspaceRoot: string,
  manifest: NpmManifest,
  plugins: readonly RepoRulesPlugin[] = getCachedWorkspacePlugins(workspaceRoot),
): Readonly<Record<string, unknown>> {
  for (const field of DERIVED_TOP_LEVEL_FIELDS) {
    if (field in manifest) throw new Error(`the manifest holds '${field}', a field the CEL facts derive`);
  }
  const central = centralVersions(workspaceRoot);
  const neverReleased = manifest.versioning?.neverReleasedGenerations ?? NEVER_RELEASED_GENERATIONS;
  const vendoredFieldPath = manifest.vendoring?.packageJsonField ?? ['fhevm', 'vendoredFrom'];
  const generationKeys = Object.values(manifest.generations ?? {})
    .flatMap(({ current, previous }) => [current, previous?.path])
    .filter((key): key is string => key !== undefined);

  const packages = Object.fromEntries(
    Object.entries(manifest.packages).map(([key, entry]) => {
      for (const field of DERIVED_FIELDS) {
        if (field in entry)
          throw new Error(`${key}: the manifest entry holds '${field}', a field the CEL facts derive`);
      }
      const generation = generationKeys.find((generationKey) => isUnder(generationKey, key));
      const pins = (entry.vendored ?? []).flatMap((element) =>
        typeof element.source === 'string'
          ? []
          : [
              {
                relPath: element.relPath,
                repository: normalizeRepository(element.source.repository),
                tag: element.source.tag,
                commit: element.source.commit,
                from: element.source.from,
              },
            ],
      );
      const devOwners = Object.entries(manifest.packages)
        .filter(([, owner]) => owner.kind === 'dev' && owner.publishedRelPath === key)
        .map(([ownerKey]) => ownerKey);
      const packageJson = readPackageJson(join(workspaceRoot, key, 'package.json'));
      const vendoredFrom = readNestedField(packageJson, vendoredFieldPath);
      return [
        key,
        {
          ...entry,
          packageJson,
          ...(generation === undefined ? {} : { generation }),
          pins,
          devOwners,
          ...membership(key, entry),
          ...(entry.kind === 'published' ? { npmDistributed: isNpmPackage(entry) } : {}),
          fileLinks: fileLinks(key, packageJson, manifest),
          ...(entry.kind === 'published' && central?.[key] !== undefined ? { central: central[key] } : {}),
          ...lineOf(generation, neverReleased),
          moduleKinds: isRecord(packageJson) ? consumerModuleKinds(packageJson as PackageJson) : [],
          ...(vendoredFrom === undefined ? {} : { vendoredFrom }),
        },
      ];
    }),
  );
  const testPorts = testPortsFacts(workspaceRoot, manifest);
  const pluginFacts = mergePluginCelFacts(workspaceRoot, manifest, plugins, new Set(DERIVED_TOP_LEVEL_FIELDS));
  return JSON.parse(
    JSON.stringify({
      ...manifest,
      ...releaseLine(manifest, neverReleased),
      ...(testPorts === undefined ? {} : { testPorts }),
      ...pluginFacts,
      packages,
    }),
  ) as Readonly<Record<string, unknown>>;
}

/** The central versions by key; undefined when `versions.json` is missing or cannot be read. */
function centralVersions(workspaceRoot: string): Readonly<Record<string, string>> | undefined {
  try {
    return loadVersions(workspaceRoot).packages;
  } catch {
    return undefined;
  }
}

/** The line of a generation folder, `major.minor`; undefined for a never-released generation or a foreign name. */
function generationLine(generationKey: string, neverReleased: readonly string[]): string | undefined {
  const version = parseGenerationName(posix.basename(generationKey));
  if (version === undefined) return undefined;
  const line = `${String(version.major)}.${String(version.minor)}`;
  return neverReleased.includes(line) ? undefined : line;
}

function lineOf(
  generation: string | undefined,
  neverReleased: readonly string[],
): { readonly generationLine?: string } {
  const line = generation === undefined ? undefined : generationLine(generation, neverReleased);
  return line === undefined ? {} : { generationLine: line };
}

/** The branch release line (VERSD-05), or the reason there is none. */
function releaseLine(
  manifest: NpmManifest,
  neverReleased: readonly string[],
): { readonly releaseLine: string } | { readonly releaseLineNote: string } {
  const currents = Object.values(manifest.generations ?? {}).map(({ current }) => current);
  if (currents.length === 0) return { releaseLineNote: 'no generations' };
  const lines = [
    ...new Set(
      currents.map((key) => generationLine(key, neverReleased)).filter((line): line is string => line !== undefined),
    ),
  ].sort();
  if (lines.length === 0) return { releaseLineNote: 'every current generation will never be released' };
  if (lines.length > 1) {
    return { releaseLineNote: `the current generations name more than one line: ${lines.join(', ')}` };
  }
  return { releaseLine: lines[0]! };
}

function readNestedField(obj: unknown, path: readonly string[]): unknown {
  let current: unknown = obj;
  for (const segment of path) {
    if (!isRecord(current) || !(segment in current)) return undefined;
    current = current[segment];
  }
  return current;
}

/** The installation root of a member, and its key as that root's `workspaces` writes it; nothing for a non-member. */
function membership(
  key: string,
  entry: NpmManifest['packages'][string],
): { readonly installationRoot?: string; readonly workspacesEntry?: string } {
  const installationRoot = entry.memberOf ?? '.';
  // A member outside the folder of its root is rejected by the loader (TOPOR-03.5): it has no workspaces entry.
  if (!entry.member || !isUnder(installationRoot, key)) return {};

  const workspacesEntry = installationRoot === '.' ? key.slice('./'.length) : key.slice(installationRoot.length + 1);
  return { installationRoot, workspacesEntry };
}

/** The dependency fields of a package.json whose `file:` links a render must resolve (DISTR-03). */
const LINK_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
  'overrides',
] as const;

type FileLink = { readonly field: string; readonly name: string; readonly spec: string; readonly target?: string };

/** Each `file:` link of a package.json, with the manifest key it resolves to from the folder of `key`. */
function fileLinks(key: string, packageJson: unknown, manifest: NpmManifest): readonly FileLink[] {
  if (!isRecord(packageJson)) return [];

  return LINK_FIELDS.flatMap((field) =>
    linksOf(packageJson[field]).map(({ name, spec }) => {
      const resolved = posix.normalize(posix.join(key, spec.slice('file:'.length)));
      const target = resolved === '.' ? '.' : `./${resolved.replace(/\/$/, '')}`;
      return { field, name, spec, ...(target in manifest.packages ? { target } : {}) };
    }),
  );
}

/** The `file:` specs of a dependency field, nested overrides included, each under the name it is written for. */
function linksOf(value: unknown): readonly { readonly name: string; readonly spec: string }[] {
  if (!isRecord(value)) return [];

  return Object.entries(value).flatMap(([name, spec]) => {
    if (typeof spec === 'string') return spec.startsWith('file:') ? [{ name, spec }] : [];
    return linksOf(spec);
  });
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readPackageJson(path: string): unknown {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as unknown) : {};
}

type TestPortFact = { readonly index: number; readonly name: string; readonly port: number };
type TestPortGroupFact = {
  readonly index: number;
  readonly name: string;
  readonly first: number;
  readonly last: number;
  readonly ports: readonly TestPortFact[];
};
type TestPortsFacts = {
  readonly expectedGroups: readonly string[];
  readonly currentGroups: readonly string[];
  readonly groups: readonly TestPortGroupFact[];
};

/** Ordered facts of the configured test-port registry, or undefined when missing/malformed (reported by TS). */
function testPortsFacts(workspaceRoot: string, manifest: NpmManifest): TestPortsFacts | undefined {
  const configPath = manifest.tooling?.testPorts?.configPath ?? 'test-ports.config.json';
  const filePath = join(workspaceRoot, configPath);
  if (!existsSync(filePath)) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return undefined;
  }
  if (!isRecord(parsed) || !isRecord(parsed.groups)) return undefined;

  const groups: TestPortGroupFact[] = [];
  for (const [index, [name, group]] of Object.entries(parsed.groups).entries()) {
    if (!isRecord(group) || !Array.isArray(group.range) || !isRecord(group.ports)) return undefined;
    const [first, last] = group.range as readonly unknown[];
    if (group.range.length !== 2 || typeof first !== 'number' || !Number.isInteger(first)) return undefined;
    if (typeof last !== 'number' || !Number.isInteger(last)) return undefined;
    const ports: TestPortFact[] = [];
    for (const [portIndex, [portName, port]] of Object.entries(group.ports).entries()) {
      if (typeof port !== 'number' || !Number.isInteger(port)) return undefined;
      ports.push({ index: portIndex, name: portName, port });
    }
    groups.push({ index, name, first, last, ports });
  }

  const generations = Object.values(manifest.generations ?? {});
  const currentGroups = generations.map((g) => g.current.replace(/^\.\//, ''));
  const previousGroups = generations.flatMap((g) =>
    g.previous === undefined ? [] : [g.previous.path.replace(/^\.\//, '')],
  );
  const staticGroups = manifest.tooling?.testPorts?.staticGroups ?? ['shared', 'foundry/forge-fhevm-std'];
  return {
    expectedGroups: [...staticGroups, ...currentGroups, ...previousGroups],
    currentGroups,
    groups,
  };
}
