// `version apply`: reconcile every derived version from sdk/versions.json. The plan is computed from the
// central file alone — the tree is consulted only to learn what differs — and it is refused unless the
// worktree is clean or carries exactly one unstaged change, the central file itself, so every derived diff
// stays attributable to the operation. Writes are the planned package.json lines, the embedded version in
// each committed generated file, the payload version lines of each isolated consumer fixture's lockfile
// (edited in place, never re-resolved), and, per installation root, one lockfile refresh whose diff must be
// exactly the planned member version lines. No rollback: a failure leaves the diff for inspection and the
// next run refuses until only the central file is modified.

import type { NpmManifest } from '../manifest.ts';
import type { ConsumerLockPin } from './checks/consumer-lockfiles.ts';
import type { GenerationFamily } from './checks/generations.ts';
import type { LoadedPackage } from './npm.ts';
import type { RegistryFetch } from './package-versions.ts';
import type { CentralPayload, GeneratedVersion, InstallationLock, LockEntry } from './version-check.ts';
import type { VersionsFile } from './versions.ts';
import type { Violation } from './diagnostics.ts';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { readConsumerLockPins } from './checks/consumer-lockfiles.ts';
import { generationFamilies, generationOf } from './checks/generations.ts';
import { releaseBranchOf } from './generation-names.ts';
import { loadPackages } from './npm.ts';
import { distributionChannels, npmjsStatus } from './package-versions.ts';
import { compareVersions, parseVersion } from './semver.ts';
import {
  centralPayloads,
  inspectVersions,
  memberEntries,
  readGeneratedVersions,
  readInstallationLocks,
} from './version-check.ts';
import { VERSIONS_FILE, generationNameOf, loadVersions, validateVersionGraph } from './versions.ts';

/** Runs git in a directory and returns stdout; injected so tests never shell out. */
export type GitRunner = (args: readonly string[], cwd: string) => string;

export const runGit: GitRunner = (args: readonly string[], cwd: string) =>
  execFileSync('git', [...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

/** Runs npm in an installation root; injected so tests simulate the lockfile refresh instead of running it. */
export type NpmRunner = (args: readonly string[], cwd: string) => void;

export const runNpm: NpmRunner = (args: readonly string[], cwd: string) => {
  execFileSync('npm', [...args], {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
};

const LOCK_REFRESH = ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'] as const;

export type WorktreeState =
  | { readonly kind: 'clean' }
  | { readonly kind: 'central-edit' }
  | {
      readonly kind: 'dirty';
      readonly paths: readonly string[];
    };

/** One central entry that differs from HEAD: a new payload has no `from`. */
export type CentralTransition = {
  readonly key: string;
  readonly from?: string;
  readonly to: string;
};

/** One derived field to bring in line with the central version. */
export type DerivedWrite = {
  readonly path: string;
  readonly description: string;
  readonly from: string;
  readonly to: string;
  /** Set on a generated-file write only: locates the embedded version (group 1) to replace. */
  readonly pattern?: RegExp;
  /** Set on a consumer-lockfile write only: the `packages` entry whose `version` is replaced. */
  readonly lockNode?: string;
};

export type ApplyPlan = {
  readonly transitions: readonly CentralTransition[];
  readonly writes: readonly DerivedWrite[];
};

/**
 * Clean, the central file alone unstaged, or dirty with the offending repo-relative paths. Scoped to the workspace.
 */
export function classifyWorktree(workspaceRoot: string, git: GitRunner = runGit): WorktreeState {
  const central = `${_repoPrefix(workspaceRoot, git)}${VERSIONS_FILE}`;
  const lines = git(['status', '--porcelain', '--', '.'], workspaceRoot)
    .split('\n')
    .filter((line: string) => line !== '');
  if (lines.length === 0) return { kind: 'clean' };
  if (lines.length === 1 && lines[0] === ` M ${central}`) return { kind: 'central-edit' };
  return {
    kind: 'dirty',
    paths: lines.map((line: string) => line.slice(3)),
  };
}

export type CentralDiffAgainstHeadParameters = {
  readonly workspaceRoot: string;
  readonly versions: VersionsFile;
  readonly allowDowngrade?: boolean;
  readonly git?: GitRunner;
};

/**
 * Every entry that differs from HEAD's central file; each existing one must strictly increase unless
 * `allowDowngrade`.
 *
 * The rule stands in for "a published version is never reused", which is what npmjs.com enforces and
 * cannot be undone. It is a proxy, though — it compares against HEAD, not against the registry — so it
 * also refuses a move that is perfectly safe because nothing was ever published under the old version.
 * Turning a release back into a prerelease (`0.12.0` → `0.12.0-0`) is the case that hits this: SemVer
 * §11 sorts a prerelease BELOW its release, so it reads as a downgrade. `--allow-downgrade` waives the
 * proxy; `--check-npmjs` still asks the registry the real question.
 */
export function centralDiffAgainstHead(params: CentralDiffAgainstHeadParameters): readonly CentralTransition[] {
  const { workspaceRoot, versions, allowDowngrade = false, git = runGit } = params;

  const head = _headVersions(workspaceRoot, git);
  return Object.entries(versions.packages).flatMap(([key, to]: [string, string]) => {
    const from = head[key];
    if (from === to) return [];
    if (from !== undefined && !allowDowngrade && !_increases(from, to)) {
      throw new Error(
        `${VERSIONS_FILE}: ${key} goes from ${from} to ${to}; a central version only moves forward ` +
          '(pass --allow-downgrade if nothing was ever published under the old version)',
      );
    }
    return [
      from === undefined
        ? {
            key,
            to,
          }
        : {
            key,
            from,
            to,
          },
    ];
  });
}

/**
 * What is wrong with moving the version of a previous generation: nothing publishes it from this branch, so the
 * new version would never exist. `version check` cannot see it, because it does not know the old value.
 */
export function previousGenerationMoves(
  families: readonly GenerationFamily[],
  transitions: readonly CentralTransition[],
): readonly string[] {
  return families.flatMap((family: GenerationFamily) =>
    transitions.flatMap(({ key, from }: CentralTransition) => {
      if (from === undefined || family.previous === undefined || generationOf(family, key) !== 'previous') return [];
      const branch = releaseBranchOf(generationNameOf(family.previous)) ?? 'its own branch';
      return [`'${key}' is the previous generation, released from ${branch}: set it back to ${from}`];
    }),
  );
}

export type PlanDerivedWritesParameters = {
  readonly workspaceRoot: string;
  readonly packages: readonly LoadedPackage[];
  readonly versions: VersionsFile;
  readonly locks: readonly InstallationLock[];
  readonly generated?: readonly GeneratedVersion[];
  readonly consumerPins?: readonly ConsumerLockPin[];
};

/**
 * The derived fields that disagree with the central file: package.json versions, generated version files,
 * lockfile member lines, then consumer lockfile pins.
 */
export function planDerivedWrites(params: PlanDerivedWritesParameters): readonly DerivedWrite[] {
  const { workspaceRoot, packages, versions, locks, generated = [], consumerPins = [] } = params;

  const writes = centralPayloads(packages, versions).flatMap(({ pkg, central }: CentralPayload) => [
    ..._packageWrite(workspaceRoot, pkg, central),
    ...generated.flatMap((entry: GeneratedVersion) =>
      _generatedWrite({
        workspaceRoot,
        pkg,
        generated: entry,
        central,
      }),
    ),
    ...locks.flatMap((lock: InstallationLock) =>
      _lockWrites({
        workspaceRoot,
        lock,
        pkg,
        central,
      }),
    ),
    ...consumerPins.flatMap((pin: ConsumerLockPin) =>
      _consumerLockWrite({
        workspaceRoot,
        pkg,
        pin,
        central,
      }),
    ),
  ]);
  // A link and its target can name the same versioned node; it is written once.
  const seen = new Set<string>();
  return writes.filter((write: DerivedWrite) => {
    if (write.lockNode === undefined) return true;
    const key = `${write.path}\0${write.lockNode}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The plan for the operator: what the central edit is, and what would be reconciled from it.
 */
export function formatPlan(plan: ApplyPlan, packages: readonly LoadedPackage[]): string {
  const name = (key: string): string => packages.find((pkg: LoadedPackage) => pkg.key === key)?.packageJson.name ?? key;
  const transitions = plan.transitions.map(
    (t: CentralTransition) => `  ${name(t.key)}  ${t.from ?? '(new)'} → ${t.to}`,
  );
  const writes = plan.writes.map((w: DerivedWrite) => `  ${w.path}  ${w.description} ${w.from} → ${w.to}`);
  return [
    ...(transitions.length === 0 ? ['no central edit'] : [`central edit${_plural(transitions)}`, ...transitions]),
    ...(writes.length === 0 ? ['nothing to reconcile: derived files already agree'] : ['would reconcile', ...writes]),
  ].join('\n');
}

export type PlanVersionApplyParameters = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly allowDowngrade?: boolean;
  readonly git?: GitRunner;
};

/**
 * Classify, validate the graph, diff against HEAD, plan. Throws rather than planning on a dirty tree.
 */
export function planVersionApply(params: PlanVersionApplyParameters): ApplyPlan {
  const { workspaceRoot, manifest, allowDowngrade = false, git = runGit } = params;

  const state = classifyWorktree(workspaceRoot, git);
  if (state.kind === 'dirty') {
    throw new Error(
      `version apply: only ${VERSIONS_FILE} may be modified; resolve first:\n  ${state.paths.join('\n  ')}`,
    );
  }
  const versions = loadVersions(workspaceRoot);
  const graph = validateVersionGraph(manifest, versions);
  if (graph.length > 0) {
    throw new Error(
      `version apply: ${VERSIONS_FILE} is not a valid graph:\n  ${graph.map((v: Violation) => v.message).join('\n  ')}`,
    );
  }
  const transitions =
    state.kind === 'central-edit'
      ? centralDiffAgainstHead({
          workspaceRoot,
          versions,
          allowDowngrade,
          git,
        })
      : [];
  const moves = previousGenerationMoves(generationFamilies(manifest), transitions);
  if (moves.length > 0) throw new Error(`version apply: ${VERSIONS_FILE}:\n  ${moves.join('\n  ')}`);
  const packages = loadPackages(workspaceRoot, manifest);
  return {
    transitions,
    writes: planDerivedWrites({
      workspaceRoot,
      packages,
      versions,
      locks: readInstallationLocks(workspaceRoot, packages),
      generated: readGeneratedVersions(packages),
      consumerPins: readConsumerLockPins(packages, versions),
    }),
  };
}

/**
 * Registry guard: a changed npm-distributed version must not already be on npmjs.com. A registry failure refuses too.
 */
export async function guardNpmjs(
  transitions: readonly CentralTransition[],
  packages: readonly LoadedPackage[],
  fetchRegistry: RegistryFetch,
): Promise<void> {
  for (const transition of transitions) {
    const pkg = packages.find((candidate: LoadedPackage) => candidate.key === transition.key);
    if (pkg === undefined || !distributionChannels(pkg.inventory).includes('npm')) continue;
    const name = pkg.packageJson.name ?? transition.key;
    const status = await npmjsStatus(name, transition.to, fetchRegistry);
    if (status.kind === 'published') throw new Error(`version apply: ${name}@${transition.to} is already on npmjs.com`);
    if (status.kind === 'error') throw new Error(`version apply: cannot ask npmjs.com about ${name}: ${status.detail}`);
  }
}

export type ApplyPlanParameters = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly plan: ApplyPlan;
  readonly npm?: NpmRunner;
  readonly git?: GitRunner;
};

/**
 * Write the plan: package.json lines, generated version files and consumer lockfile pins, then one lockfile
 * refresh per root, each proven to change only its planned lines.
 */
export function applyPlan(params: ApplyPlanParameters): void {
  const { workspaceRoot, manifest, plan, npm = runNpm, git = runGit } = params;

  for (const write of plan.writes.filter(_isPackageWrite)) writePackageVersion(join(workspaceRoot, write.path), write);
  for (const write of plan.writes.filter(_isGeneratedWrite)) {
    writeGeneratedVersion(join(workspaceRoot, write.path), write);
  }
  for (const write of plan.writes.filter(_isConsumerLockWrite)) {
    writeLockNodeVersion(join(workspaceRoot, write.path), write);
  }
  for (const lock of _lockPaths(plan)) {
    _assertUnchangedFromHead(workspaceRoot, lock, git);
    npm(LOCK_REFRESH, join(workspaceRoot, lock, '..'));
    _assertLockDiffIsPlanned({
      workspaceRoot,
      lock,
      plan,
      git,
    });
  }
  _assertOnlyPlannedChanges(workspaceRoot, plan, git);
  const postflight = inspectVersions(workspaceRoot, manifest).violations;
  if (postflight.length > 0) {
    throw new Error(
      `version apply: derived files still disagree after writing:\n  ${postflight.map((v: Violation) => v.message).join('\n  ')}`,
    );
  }
}

/**
 * Replace the one `"version": "<from>"` line by text, so the file's formatting survives untouched.
 */
export function writePackageVersion(file: string, write: DerivedWrite): void {
  const text = readFileSync(file, 'utf8');
  const line = new RegExp(`^(\\s*"version":\\s*")${_escapeRegExp(write.from)}(")`, 'gm');
  const matches = text.match(line) ?? [];
  if (matches.length !== 1) {
    throw new Error(`${file}: expected exactly one "version": "${write.from}" line, found ${String(matches.length)}`);
  }
  writeFileSync(file, text.replace(line, `$1${write.to}$2`));
}

/**
 * Replace the embedded version captured by the write's pattern, and nothing else: the generator's output
 * is otherwise left byte-for-byte, so fhevm-npm needs no generator and no other workspace installed.
 */
export function writeGeneratedVersion(file: string, write: DerivedWrite): void {
  if (write.pattern === undefined) throw new Error(`${file}: not a generated-file write`);
  const text = readFileSync(file, 'utf8');
  const flags = write.pattern.flags.replace('g', '');
  const matches = [...text.matchAll(new RegExp(write.pattern.source, `${flags}gd`))];
  const match = matches[0];
  const span = match?.indices?.[1];
  if (matches.length !== 1 || match?.[1] !== write.from || span === undefined) {
    throw new Error(
      `${file}: expected exactly one ${String(write.pattern)} embedding ${write.from}, found ` +
        (matches.length === 1 ? (match?.[1] ?? 'none') : String(matches.length)),
    );
  }
  writeFileSync(file, text.slice(0, span[0]) + write.to + text.slice(span[1]));
}

/**
 * Replace one `packages` entry's `"version"` line in a lockfile, by text, without npm: re-resolving would move
 * every other dependency too. Proven afterwards: the parsed lockfile differs from the original in that one
 * value and nowhere else.
 */
export function writeLockNodeVersion(file: string, write: DerivedWrite): void {
  const node = write.lockNode;
  if (node === undefined) throw new Error(`${file}: not a consumer-lockfile write`);
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');
  const opening = new RegExp(`^(\\s*)${_escapeRegExp(JSON.stringify(node))}: \\{$`);
  const starts = lines.flatMap((line: string, index: number) => (opening.test(line) ? [index] : []));
  if (starts.length !== 1) {
    throw new Error(`${file}: expected exactly one entry ${JSON.stringify(node)}, found ${String(starts.length)}`);
  }
  const start = starts[0] ?? 0;
  const indent = opening.exec(lines[start] ?? '')?.[1] ?? '';
  const end = lines.findIndex(
    (line: string, index: number) => index > start && /^\s*\},?$/.test(line) && line.startsWith(`${indent}}`),
  );
  const versionLine = new RegExp(`^(${indent}\\s+"version":\\s*")${_escapeRegExp(write.from)}(",?)$`);
  const hits = lines.flatMap((line: string, index: number) =>
    index > start && index < end && versionLine.test(line) ? [index] : [],
  );
  const hit = hits[0];
  if (end === -1 || hits.length !== 1 || hit === undefined) {
    throw new Error(
      `${file}: expected exactly one "version": "${write.from}" in ${node}, found ${String(hits.length)}`,
    );
  }
  lines[hit] = (lines[hit] ?? '').replace(versionLine, `$1${write.to}$2`);
  const updated = lines.join('\n');
  const expected = JSON.parse(text) as { packages: Record<string, { version?: string }> };
  const entry = expected.packages[node];
  if (entry !== undefined) entry.version = write.to;
  if (JSON.stringify(JSON.parse(updated)) !== JSON.stringify(expected)) {
    throw new Error(`${file}: rewriting ${node} would change more than its version; nothing written`);
  }
  writeFileSync(file, updated);
}

function _isPackageWrite(write: DerivedWrite): boolean {
  return write.path.endsWith('package.json');
}

function _isGeneratedWrite(write: DerivedWrite): boolean {
  return write.pattern !== undefined;
}

function _isConsumerLockWrite(write: DerivedWrite): boolean {
  return write.lockNode !== undefined;
}

/**
 * Installation-root lockfiles: every write that is not edited in place.
 */
function _lockPaths(plan: ApplyPlan): readonly string[] {
  const refreshed = plan.writes.filter(
    (write: DerivedWrite) => !_isPackageWrite(write) && !_isGeneratedWrite(write) && !_isConsumerLockWrite(write),
  );
  return [...new Set(refreshed.map((write: DerivedWrite) => write.path))];
}

/**
 * Refreshing a lock that already differs from HEAD would hide someone else's change inside this operation.
 */
function _assertUnchangedFromHead(workspaceRoot: string, lock: string, git: GitRunner): void {
  if (git(['diff', '--name-only', 'HEAD', '--', lock], workspaceRoot).trim() !== '') {
    throw new Error(`version apply: ${lock} already differs from HEAD; commit or restore it first`);
  }
}

type AssertLockDiffIsPlannedParameters = {
  readonly workspaceRoot: string;
  readonly lock: string;
  readonly plan: ApplyPlan;
  readonly git: GitRunner;
};

/**
 * The lock's diff must be exactly the planned member version lines: the removed values are the `from`s,
 * the added values the `to`s, and nothing else moved. Anything more is unrelated drift, which fails.
 */
function _assertLockDiffIsPlanned(params: AssertLockDiffIsPlannedParameters): void {
  const { workspaceRoot, lock, plan, git } = params;

  const planned = plan.writes.filter((write: DerivedWrite) => write.path === lock);
  const changed = git(['diff', '--unified=0', '--', lock], workspaceRoot)
    .split('\n')
    .filter((line: string) => /^[-+][^-+]/.test(line));
  const values = (sign: string): string[] =>
    changed
      .filter((line: string) => line.startsWith(sign))
      .map(_versionValue)
      .sort();
  const expected = (pick: (write: DerivedWrite) => string): string[] => planned.map(pick).sort();
  const asPlanned =
    changed.length === planned.length * 2 &&
    values('-').join(',') === expected((w: DerivedWrite) => w.from).join(',') &&
    values('+').join(',') === expected((w: DerivedWrite) => w.to).join(',');
  if (!asPlanned) {
    throw new Error(`version apply: ${lock} changed beyond the planned version lines; inspect \`git diff -- ${lock}\``);
  }
}

function _versionValue(diffLine: string): string {
  return /"version":\s*"([^"]+)"/.exec(diffLine)?.[1] ?? diffLine;
}

/**
 * Everything modified in the workspace is the central file or a planned path; nothing else, nothing untracked.
 */
function _assertOnlyPlannedChanges(workspaceRoot: string, plan: ApplyPlan, git: GitRunner): void {
  const prefix = _repoPrefix(workspaceRoot, git);
  const allowed = new Set([
    `${prefix}${VERSIONS_FILE}`,
    ...plan.writes.map((write: DerivedWrite) => `${prefix}${write.path}`),
  ]);
  const stray = git(['status', '--porcelain', '--', '.'], workspaceRoot)
    .split('\n')
    .filter((line: string) => line !== '' && !allowed.has(line.slice(3)));
  if (stray.length > 0) throw new Error(`version apply: unplanned changes appeared:\n  ${stray.join('\n  ')}`);
}

function _escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The workspace's path inside the repository ('sdk/'), which porcelain paths are relative to.
 */
function _repoPrefix(workspaceRoot: string, git: GitRunner): string {
  return git(['rev-parse', '--show-prefix'], workspaceRoot).trim();
}

function _headVersions(workspaceRoot: string, git: GitRunner): Readonly<Record<string, string>> {
  const shown = git(['show', `HEAD:${_repoPrefix(workspaceRoot, git)}${VERSIONS_FILE}`], workspaceRoot);
  return (JSON.parse(shown) as { packages?: Record<string, string> }).packages ?? {};
}

function _increases(from: string, to: string): boolean {
  const [a, b] = [parseVersion(from), parseVersion(to)];
  return a !== undefined && b !== undefined && compareVersions(a, b) < 0;
}

function _packageWrite(workspaceRoot: string, pkg: LoadedPackage, central: string): readonly DerivedWrite[] {
  const from = pkg.packageJson.version ?? '';
  if (from === central) return [];
  return [
    {
      path: relative(workspaceRoot, join(pkg.directory, 'package.json')),
      description: 'version',
      from,
      to: central,
    },
  ];
}

type GeneratedWriteParameters = {
  readonly workspaceRoot: string;
  readonly pkg: LoadedPackage;
  readonly generated: GeneratedVersion;
  readonly central: string;
};

/**
 * A file the pattern cannot read is refused at plan time, before anything is written: rewriting it blind
 * would replace whatever the generator now emits.
 */
function _generatedWrite(params: GeneratedWriteParameters): readonly DerivedWrite[] {
  const { workspaceRoot, pkg, generated, central } = params;

  const { file, version } = generated;
  if (file.packageKey !== pkg.key || version === central) return [];
  const path = relative(workspaceRoot, join(pkg.directory, file.path));
  if (version === undefined) {
    throw new Error(
      `version apply: ${path} embeds no version matching ${String(file.pattern)}; run ${file.regenerate}`,
    );
  }
  return [
    {
      path,
      description: 'generated version',
      from: version,
      to: central,
      pattern: file.pattern,
    },
  ];
}

type ConsumerLockWriteParameters = {
  readonly workspaceRoot: string;
  readonly pkg: LoadedPackage;
  readonly pin: ConsumerLockPin;
  readonly central: string;
};

/**
 * A pin with no version has no line to edit; only regeneration can add one, so it is refused at plan time.
 */
function _consumerLockWrite(params: ConsumerLockWriteParameters): readonly DerivedWrite[] {
  const { workspaceRoot, pkg, pin, central } = params;

  if (pin.payload.key !== pkg.key || pin.version === central || (pin.link && pin.version === undefined)) return [];
  const path = relative(workspaceRoot, join(workspaceRoot, pin.lockKey));
  if (pin.version === undefined) {
    throw new Error(
      `version apply: ${path} records no version for '${pin.label}'; run ` +
        `\`test-consumer-regenerate-package-lock ${pin.consumerKey}\``,
    );
  }
  return [
    {
      path,
      description: `${pin.versionNodeKey} version`,
      from: pin.version,
      to: central,
      lockNode: pin.versionNodeKey,
    },
  ];
}

type LockWritesParameters = {
  readonly workspaceRoot: string;
  readonly lock: InstallationLock;
  readonly pkg: LoadedPackage;
  readonly central: string;
};

function _lockWrites(params: LockWritesParameters): readonly DerivedWrite[] {
  const { workspaceRoot, lock, pkg, central } = params;

  return memberEntries(lock, pkg.directory)
    .filter(([, entry]: [string, LockEntry]) => entry.version !== central)
    .map(([path, entry]: [string, LockEntry]) => ({
      path: relative(workspaceRoot, join(lock.rootDirectory, 'package-lock.json')),
      description: `${path} version`,
      from: entry.version ?? '',
      to: central,
    }));
}

function _plural(items: readonly unknown[]): string {
  return items.length === 1 ? '' : 's';
}
