// The derived places of the central versions (VERSD-02): each place VERSR-02 lists, with what it holds now.

import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { HH_V2_CONSTANTS_FILE, hhV2ConstantsEntries, hhV2RecordedVersions } from '../commands/sync-hh-v2-constants.ts';
import type { NpmManifest } from '../manifest.ts';
import { isUnder } from './bump-selector.ts';
import { readConsumerLockPins } from './checks/consumer-lockfiles.ts';
import { loadPackages } from './npm.ts';
import {
  centralPayloads,
  generatedVersionFiles,
  memberEntries,
  readGeneratedVersions,
  readInstallationLocks,
} from './version-check.ts';
import { loadVersions } from './versions.ts';

/** One derived place: the file, the field in it, the value it holds, what writes it and the rule that owns it. */
export type DerivedPlace = {
  /** Relative to the workspace root, with a leading `./`. */
  readonly file: string;
  readonly field: string;
  /** Undefined when the place holds no version. */
  readonly value: string | undefined;
  readonly writer: string;
  /** The sub-rule of VERSR-02 that owns the place, or `none`. */
  readonly rule: string;
};

const VERSION_APPLY = '`version apply`';
/** A package of a previous generation is a frozen copy (R-04): nothing writes its places. */
const FROZEN = 'none (previous generation)';

/** Every derived place of every published package with a central version, in the order of versions.json. */
export function derivedPlaces(workspaceRoot: string, manifest: NpmManifest): readonly DerivedPlace[] {
  const versions = loadVersions(workspaceRoot);
  const packages = loadPackages(workspaceRoot, manifest);
  const locks = readInstallationLocks(workspaceRoot, packages);
  const generated = readGeneratedVersions(packages, generatedVersionFiles(packages));
  const pins = readConsumerLockPins(packages, versions);
  const previous = Object.values(manifest.generations ?? {}).flatMap(({ previous: folder }) =>
    folder === undefined ? [] : [folder.path],
  );
  const file = (path: string): string => `./${relative(workspaceRoot, path)}`;

  const places = centralPayloads(packages, versions).flatMap(({ pkg }): DerivedPlace[] => {
    const frozen = previous.some((folder) => isUnder(folder, pkg.key));
    const writer = (live: string): string => (frozen ? FROZEN : live);
    return [
      {
        file: file(join(pkg.directory, 'package.json')),
        field: 'version',
        value: pkg.packageJson.version,
        writer: writer(VERSION_APPLY),
        rule: 'VERSR-02.1',
      },
      ...locks.flatMap((lock) =>
        memberEntries(lock, pkg.directory).map(([path, entry]) => ({
          file: file(join(lock.rootDirectory, 'package-lock.json')),
          field: `packages["${path}"].version`,
          value: entry.version,
          writer: writer(VERSION_APPLY),
          rule: 'VERSR-02.2',
        })),
      ),
      ...generated
        .filter(({ file: generatedFile }) => generatedFile.packageKey === pkg.key)
        .map(({ file: generatedFile, version }) => ({
          file: file(join(pkg.directory, generatedFile.path)),
          field: `group 1 of ${String(generatedFile.pattern)}`,
          value: version,
          writer: writer(`${VERSION_APPLY}, else ${generatedFile.regenerate}`),
          rule: 'VERSR-02.3',
        })),
      ...pins
        .filter((pin) => pin.payload.key === pkg.key)
        .map((pin) => ({
          file: `${pin.lockKey}`,
          field: `packages["${pin.versionNodeKey}"].version`,
          value: pin.version,
          writer: writer(VERSION_APPLY),
          rule: 'VERSR-02.4',
        })),
    ];
  });
  return [...places, ...hhV2Places(workspaceRoot)];
}

/** VERSR-02.5, Hardhat 2 only: the two spots of constants.ts that record the host-contracts-cleartext version. */
function hhV2Places(workspaceRoot: string): readonly DerivedPlace[] {
  const path = join(workspaceRoot, HH_V2_CONSTANTS_FILE);
  if (!existsSync(path)) return [];
  const entry = hhV2ConstantsEntries(workspaceRoot).find(
    (each) => each.block === 'FHEVM_HOST_CONTRACTS_CLEARTEXT_PACKAGE',
  );
  if (entry === undefined) return [];
  const recorded = hhV2RecordedVersions(readFileSync(path, 'utf8'), entry);
  const place = (field: string, value: string | undefined): DerivedPlace => ({
    file: `./${HH_V2_CONSTANTS_FILE}`,
    field,
    value,
    writer: '`sync hh-v2-constants`',
    rule: 'VERSR-02.5',
  });
  return [
    place(`the '// ${entry.packageName}@' comment`, recorded.comment),
    place(`${entry.block}.version`, recorded.field),
  ];
}

/** The places as a table: file, field, value, writer, rule. */
export function formatDerivedPlaces(places: readonly DerivedPlace[]): string {
  const rows = [
    ['FILE', 'FIELD', 'VALUE', 'WRITER', 'RULE'],
    ...places.map((place) => [place.file, place.field, place.value ?? '(none)', place.writer, place.rule]),
  ];
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
  return rows
    .map((row) =>
      row.map((cell, column) => (column === row.length - 1 ? cell : cell.padEnd(widths[column]!))).join('  '),
    )
    .join('\n');
}
