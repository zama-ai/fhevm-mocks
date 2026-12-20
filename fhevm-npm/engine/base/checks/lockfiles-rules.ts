// The checks of the Lockfiles book (rules/lockfiles/) that `check --rule` runs: LOCKR-01 to LOCKR-05. Each returns
// its findings, each with its sub-rule, and what it cannot decide.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type NpmManifest, registeredConsumers } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { loadPackages } from '../npm.ts';
import { type PackumentFetch, fetchPackument, fetchPackuments } from '../registry-age.ts';
import { loadVersions } from '../versions.ts';
import { validateConsumerLockfiles } from './consumer-lockfiles.ts';
import { extraneousNodes } from './extraneous.ts';
import {
  type InstallReader,
  type Platform,
  validateInstalledOptionals,
  validateInstalledRequired,
} from './installed-optionals.ts';
import { committedLockfiles, downloadedNodes, lockfilePackages } from './lockfile-files.ts';
import { validateLockfileRegistry } from './lockfile-registry.ts';
import { makefileInstallViolations } from './makefile-installs.ts';
import { AIKIDO_MALWARE_LIST, lockedPackages, parseMalwareList, validateSafechain } from './safechain.ts';
import { makefileExclusions, safechainExclusionViolations } from './safechain-exclusions.ts';
import type { RuleDecision } from './vendoring-rules.ts';

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const notDecided = (reason: string): RuleDecision => ({ violations: [], undecided: [reason] });

/** A violation of an older check, under a Lockfiles sub-rule. */
function under(subRule: `LOCKR-0${number}.${number}`, violation: Violation): Violation {
  return { ...violation, rule: subRule.slice(0, 8) as Violation['rule'], subRule };
}

/** The committed lockfiles with their text, or the reason they cannot be listed. */
function readCommitted(
  workspaceRoot: string,
  ruleId: string,
):
  | { readonly files: readonly { readonly key: string; readonly text: string | undefined }[] }
  | { readonly reason: string } {
  const files = committedLockfiles(workspaceRoot);
  if (files === undefined) return { reason: `${ruleId} is not decided: git cannot list the committed lockfiles` };
  return {
    files: files.map((file) => {
      let text: string | undefined;
      try {
        text = readFileSync(join(workspaceRoot, file), 'utf8');
      } catch {
        text = undefined;
      }
      return { key: `./${file}`, text };
    }),
  };
}

/**
 * LOCKR-01: which manifest entries hold a committed `package-lock.json` directly in the folder of their key. .1 an
 * installation root, a standalone project or a registered consumer that is no member, without one; .2 any other entry
 * with one. LOCKR-01.3 is decided by no command.
 */
export function decideLockr01(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const files = committedLockfiles(workspaceRoot);
  if (files === undefined) return notDecided('LOCKR-01 is not decided: git cannot list the committed lockfiles');
  const committed = new Set(files);
  const consumers = new Set(
    Object.values(manifest.packages).flatMap((entry) => registeredConsumers(entry).map((r) => r.consumerKey)),
  );
  const violations: Violation[] = [];
  for (const [key, entry] of Object.entries(manifest.packages)) {
    const file = key === '.' ? 'package-lock.json' : `${key.slice(2)}/package-lock.json`;
    const consumer = consumers.has(key) && entry.member !== true;
    const required = entry.kind === 'workspace-root' || entry.kind === 'standalone' || consumer;
    const has = committed.has(file);
    if (required && !has) {
      violations.push({
        rule: 'LOCKR-01',
        subRule: 'LOCKR-01.1',
        packageKey: `./${file}`,
        message: consumer
          ? `missing: ${key} is a registered consumer and no member: ./fhevm-npm-cli test-consumer-regenerate-package-lock ${key}, then commit it`
          : `missing: ${key} is of kind '${String(entry.kind)}': run npm install there, then commit it`,
      });
    } else if (!required && has) {
      violations.push({
        rule: 'LOCKR-01',
        subRule: 'LOCKR-01.2',
        packageKey: `./${file}`,
        message: `${key} is of kind '${String(entry.kind)}'${entry.member === true ? ', a member' : ''}: it holds no lockfile; delete this one`,
      });
    }
  }
  return { violations, undecided: [] };
}

/**
 * LOCKR-02, on every committed lockfile: .3 JSON with a `packages` object; .1 no extraneous node; .2 each downloaded
 * node resolved from https://registry.npmjs.org/.
 */
export function decideLockr02(workspaceRoot: string): RuleDecision {
  const read = readCommitted(workspaceRoot, 'LOCKR-02');
  if ('reason' in read) return notDecided(read.reason);
  const violations: Violation[] = [];
  for (const { key, text } of read.files) {
    const packages = text === undefined ? undefined : lockfilePackages(text);
    if (text === undefined || packages === undefined) {
      violations.push({
        rule: 'LOCKR-02',
        subRule: 'LOCKR-02.3',
        packageKey: key,
        message: 'is no JSON with a "packages" object: regenerate it as LOCKR-02 says',
      });
      continue;
    }
    const lockfile = JSON.parse(text) as unknown;
    for (const node of extraneousNodes(lockfile)) {
      violations.push({
        rule: 'LOCKR-02',
        subRule: 'LOCKR-02.1',
        packageKey: key,
        message: `${node} is marked "extraneous": true: rebuild the lockfile as LOCKR-02 says`,
      });
    }
    for (const violation of validateLockfileRegistry([{ key, lockfile }]))
      violations.push(under('LOCKR-02.2', violation));
  }
  return { violations, undecided: [] };
}

/**
 * LOCKR-03, from `check consumer-lockfiles`: .1 a payload node that resolves to no published package's folder; .2 a
 * `file:` dependency with no node, or a node that resolves elsewhere. Its version lines are VERSR-02.4's, and its "not
 * a lockfileVersion 2 or 3 file" line is LOCKR-02.3's.
 */
export function decideLockr03(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  let violations: readonly Violation[];
  try {
    violations = validateConsumerLockfiles(
      workspaceRoot,
      loadPackages(workspaceRoot, manifest),
      loadVersions(workspaceRoot),
    );
  } catch (error) {
    return notDecided(`LOCKR-03 is not decided: ${errorMessage(error)}`);
  }
  return {
    violations: violations.flatMap((violation) => {
      if (/not a lockfileVersion 2 or 3 file/.test(violation.message)) return [];
      if (/: pins .+, but versions\.json says /.test(violation.message)) return [];
      if (violation.subRule === 'LOCKR-03.1' || /which is not a published payload/.test(violation.message)) {
        return [under('LOCKR-03.1', violation)];
      }
      return [under('LOCKR-03.2', violation)];
    }),
    undecided: [],
  };
}

/**
 * LOCKR-04: .1 from `check installed-optionals`, and .2 from the same reading of the other nodes, on the lockfiles of
 * manifest entries; .3 from the Makefile. Their "not valid JSON" and "no packages section" lines are LOCKR-02.3's.
 * Tests inject the platform and the disk.
 */
export function decideLockr04(
  workspaceRoot: string,
  manifest: NpmManifest,
  install: { readonly platform?: Platform; readonly reader?: InstallReader } = {},
): RuleDecision {
  const packages = loadPackages(workspaceRoot, manifest);
  const own = (violations: readonly Violation[]): readonly Violation[] =>
    violations.filter((violation) => !/is not valid JSON|has no "packages" section/.test(violation.message));
  const optionals = own(validateInstalledOptionals(packages, install.platform, install.reader));
  const required = own(validateInstalledRequired(packages, install.platform, install.reader));
  return {
    violations: [
      ...optionals.map((violation) => under('LOCKR-04.1', violation)),
      ...required.map((violation) => under('LOCKR-04.2', violation)),
      ...makefileInstallViolations(workspaceRoot, manifest),
    ],
    undecided: [],
  };
}

/** Reads Aikido's malware list; injected by tests. */
export type MalwareListFetch = () => Promise<ReadonlySet<string>>;

const fetchMalwareList: MalwareListFetch = async () => {
  const response = await fetch(AIKIDO_MALWARE_LIST, { signal: AbortSignal.timeout(60_000) });
  if (response.status !== 200) throw new Error(`HTTP ${String(response.status)}`);
  return parseMalwareList((await response.json()) as unknown);
};

/**
 * LOCKR-05: .1 no downloaded node of a committed lockfile is a LOCKD-04 safe-chain refusal, with the Makefile's
 * exemption list; .2 the exemption lists agree. It reads the network: a malware list or a publish time it cannot read
 * leaves the version not decided, and so does a node downloaded from another host than npmjs.com.
 */
export async function decideLockr05(
  workspaceRoot: string,
  readers: { readonly fetchOne?: PackumentFetch; readonly fetchMalware?: MalwareListFetch; readonly now?: Date } = {},
): Promise<RuleDecision> {
  const exclusions = safechainExclusionViolations(workspaceRoot);
  const read = readCommitted(workspaceRoot, 'LOCKR-05.1');
  if ('reason' in read) return { violations: exclusions, undecided: [read.reason] };
  const undecided: string[] = [];
  const locked = read.files.flatMap(({ key, text }) => {
    const packages = text === undefined ? undefined : lockfilePackages(text);
    if (packages === undefined) {
      undecided.push(`LOCKR-05.1 is not decided for ${key}: it is no JSON with a "packages" object (LOCKR-02.3)`);
      return [];
    }
    for (const node of downloadedNodes(packages)) {
      if (!node.resolved.startsWith('https://registry.npmjs.org/')) {
        undecided.push(
          `LOCKR-05.1 is not decided for ${key} ${node.key}: resolved from ${node.resolved}, not npmjs.com (LOCKR-02.2)`,
        );
      }
    }
    return lockedPackages(key, packages);
  });
  const ageExclusions = new Set(
    (makefileExclusions(workspaceRoot) ?? '')
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  );
  const [packuments, malware] = await Promise.all([
    fetchPackuments(
      locked.map((pkg) => pkg.name),
      readers.fetchOne ?? fetchPackument,
    ),
    (readers.fetchMalware ?? fetchMalwareList)().catch((error: unknown) => {
      undecided.push(`LOCKR-05.1 is not decided: Aikido's malware list cannot be read (${errorMessage(error)})`);
      return undefined;
    }),
  ]);
  const violations: Violation[] = [];
  for (const violation of validateSafechain(
    locked,
    packuments,
    malware,
    48,
    readers.now ?? new Date(),
    ageExclusions,
  )) {
    if (/records no publish time/.test(violation.message)) {
      undecided.push(`LOCKR-05.1 is not decided for ${violation.packageKey}: ${violation.message}`);
      continue;
    }
    violations.push(under('LOCKR-05.1', violation));
  }
  return { violations: [...violations, ...exclusions], undecided };
}
