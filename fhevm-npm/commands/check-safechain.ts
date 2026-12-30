import type { LockedPackage } from '../base/checks/safechain.ts';
import type { CommandReport } from '../base/diagnostics.ts';
import type { PackumentFetch } from '../base/registry-age.ts';
import type { NpmManifest } from '../manifest.ts';
import { join, relative } from 'node:path';
import {
  AIKIDO_MALWARE_LIST,
  committedLockfiles,
  lockedPackages,
  minimumAgeExclusions,
  parseMalwareList,
  validateSafechain,
} from '../base/checks/safechain.ts';
import { defaultLockfileReader } from '../base/checks/pinned-dependencies.ts';
import { packageDirectory } from '../base/paths.ts';
import { fetchPackument, fetchPackuments } from '../base/registry-age.ts';

/** Reads Aikido's malware list; injected by tests. A failure leaves the age check standing alone. */
export type MalwareListFetch = () => Promise<ReadonlySet<string>>;

const _fetchMalwareList: MalwareListFetch = async () => {
  const response = await fetch(AIKIDO_MALWARE_LIST, { signal: AbortSignal.timeout(60_000) });
  if (response.status !== 200) throw new Error(`HTTP ${String(response.status)}`);
  return parseMalwareList((await response.json()) as unknown);
};

export async function checkSafechain(
  options: {
    readonly workspaceRoot: string;
    readonly manifest: NpmManifest;
    readonly minAgeHours: number;
  },
  fetchOne: PackumentFetch = fetchPackument,
  fetchMalware: MalwareListFetch = _fetchMalwareList,
): Promise<CommandReport> {
  const directories = [
    ...Object.keys(options.manifest.packages).map((key: string) => packageDirectory(options.workspaceRoot, key)),
    join(options.workspaceRoot, 'fhevm-npm'),
  ];
  const lockfiles = committedLockfiles(options.workspaceRoot, directories);
  const lockfileKey = (file: string): string => `./${relative(options.workspaceRoot, file)}`;
  const locked: LockedPackage[] = lockfiles.flatMap((file: string) =>
    lockedPackages(lockfileKey(file), defaultLockfileReader(file) ?? {}),
  );

  const notes: string[] = [];
  const ageExclusions = minimumAgeExclusions({
    SAFE_CHAIN_NPM_MINIMUM_PACKAGE_AGE_EXCLUSIONS: process.env.SAFE_CHAIN_NPM_MINIMUM_PACKAGE_AGE_EXCLUSIONS,
  });
  if (ageExclusions.size > 0) {
    notes.push(
      `SAFE_CHAIN_NPM_MINIMUM_PACKAGE_AGE_EXCLUSIONS: ${[...ageExclusions].join(', ')} skip the minimum age, not the malware list`,
    );
  }
  const [packuments, malware] = await Promise.all([
    fetchPackuments(
      locked.map((pkg: LockedPackage) => pkg.name),
      fetchOne,
    ),
    fetchMalware().catch((error: unknown) => {
      notes.push(
        `Aikido malware list unreadable (${error instanceof Error ? error.message : String(error)}): only the minimum age was checked`,
      );
      return undefined;
    }),
  ]);

  return {
    command: 'check safechain',
    checkedPackageKeys: lockfiles.map(lockfileKey),
    checkedItemLabel: `lockfile(s), ${String(new Set(locked.map((pkg: LockedPackage) => `${pkg.name}@${pkg.version}`)).size)} registry package version(s)`,
    notes,
    violations: validateSafechain({
      locked,
      packuments,
      malware,
      minAgeHours: options.minAgeHours,
      now: new Date(),
      ageExclusions,
    }),
  };
}
