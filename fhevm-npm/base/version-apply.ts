// `version apply`: reconcile every derived version from sdk/versions.json. The plan is computed from the
// central file alone — the tree is consulted only to learn what differs — and it is refused unless the
// worktree is clean or carries exactly one unstaged change, the central file itself, so every derived diff
// stays attributable to the operation. Writes are the planned package.json lines, the embedded version in
// each committed generated file, the payload version lines of each isolated consumer fixture's lockfile
// (edited in place, never re-resolved), and, per installation root, one lockfile refresh whose diff must be
// exactly the planned member version lines. No rollback: a failure leaves the diff for inspection and the
// next run refuses until only the central file is modified.

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { type NpmManifest, isNpmPublished } from '../manifest.ts';
import { type ConsumerLockPin, readConsumerLockPins } from './checks/consumer-lockfiles.ts';
import { isUnder } from './bump-selector.ts';
import { type LoadedPackage, loadPackages } from './npm.ts';
import { type RegistryFetch, npmjsStatus } from './package-versions.ts';
import { releasesOf, tagsNotFetched } from './releases.ts';
import { compareVersions, parseVersion } from './semver.ts';
import {
  type GeneratedVersion,
  type InstallationLock,
  centralPayloads,
  previousGenerationFolders,
  inspectVersions,
  memberEntries,
  readGeneratedVersions,
  readInstallationLocks,
} from './version-check.ts';
import { VERSIONS_FILE, type VersionsFile, loadVersions, validateVersionGraph } from './versions.ts';

/** Runs git in a directory and returns stdout; injected so tests never shell out. */
export type GitRunner = (args: readonly string[], cwd: string) => string;

export const runGit: GitRunner = (args, cwd) =>
  execFileSync('git', [...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** Runs npm in an installation root; injected so tests simulate the lockfile refresh instead of running it. */
export type NpmRunner = (args: readonly string[], cwd: string) => void;

export const runNpm: NpmRunner = (args, cwd) => {
  execFileSync('npm', [...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
};

const LOCK_REFRESH = ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'] as const;

export type WorktreeState =
  | { readonly kind: 'clean' }
  | { readonly kind: 'central-edit' }
  | { readonly kind: 'dirty'; readonly paths: readonly string[] };

/** One central entry that differs from HEAD: a new payload has no `from`. */
export type CentralTransition = { readonly key: string; readonly from?: string; readonly to: string };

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
  /** What the plan could not judge, for stderr: no release check without the tags (VERSR-04). */
  readonly notes?: readonly string[];
};

/** Clean, the central file alone unstaged, or dirty with the offending repo-relative paths. Scoped to the workspace. */
export function classifyWorktree(workspaceRoot: string, git: GitRunner = runGit): WorktreeState {
  const central = `${repoPrefix(workspaceRoot, git)}${VERSIONS_FILE}`;
  const lines = git(['status', '--porcelain', '--', '.'], workspaceRoot)
    .split('\n')
    .filter((line) => line !== '');
  if (lines.length === 0) return { kind: 'clean' };
  if (lines.length === 1 && lines[0] === ` M ${central}`) return { kind: 'central-edit' };
  return { kind: 'dirty', paths: lines.map((line) => line.slice(3)) };
}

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
export function centralDiffAgainstHead(
  workspaceRoot: string,
  versions: VersionsFile,
  allowDowngrade = false,
  git: GitRunner = runGit,
  frozenVersions: ReadonlyMap<string, string | undefined> = new Map(),
): readonly CentralTransition[] {
  const head = headVersions(workspaceRoot, git);
  return Object.entries(versions.packages).flatMap(([key, to]) => {
    const from = head[key];
    if (from === to) return [];
    // A previous generation's value set back to its package.json version is a fix, never a downgrade (VERSR-02).
    const backToFrozen = frozenVersions.has(key) && frozenVersions.get(key) === to;
    if (from !== undefined && !allowDowngrade && !backToFrozen && !increases(from, to)) {
      throw new Error(
        `${VERSIONS_FILE}: ${key} goes from ${from} to ${to}; a central version only moves forward ` +
          '(pass --allow-downgrade if nothing was ever published under the old version)',
      );
    }
    return [from === undefined ? { key, to } : { key, from, to }];
  });
}

/**
 * The derived fields that disagree with the central file: package.json versions, generated version files,
 * lockfile member lines, then consumer lockfile pins.
 */
export function planDerivedWrites(
  workspaceRoot: string,
  packages: readonly LoadedPackage[],
  versions: VersionsFile,
  locks: readonly InstallationLock[],
  generated: readonly GeneratedVersion[] = [],
  consumerPins: readonly ConsumerLockPin[] = [],
): readonly DerivedWrite[] {
  const writes = centralPayloads(packages, versions).flatMap(({ pkg, central }) => [
    ...packageWrite(workspaceRoot, pkg, central),
    ...generated.flatMap((entry) => generatedWrite(workspaceRoot, pkg, entry, central)),
    ...locks.flatMap((lock) => lockWrites(workspaceRoot, lock, pkg, central)),
    ...consumerPins.flatMap((pin) => consumerLockWrite(workspaceRoot, pkg, pin, central)),
  ]);
  // A link and its target can name the same versioned node; it is written once.
  const seen = new Set<string>();
  return writes.filter((write) => {
    if (write.lockNode === undefined) return true;
    const key = `${write.path}\0${write.lockNode}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The plan for the operator: what the central edit is, and what would be reconciled from it. */
export function formatPlan(plan: ApplyPlan, packages: readonly LoadedPackage[]): string {
  const name = (key: string): string => packages.find((pkg) => pkg.key === key)?.packageJson.name ?? key;
  const transitions = plan.transitions.map((t) => `  ${name(t.key)}  ${t.from ?? '(new)'} → ${t.to}`);
  const writes = plan.writes.map((w) => `  ${w.path}  ${w.description} ${w.from} → ${w.to}`);
  return [
    ...(transitions.length === 0 ? ['no central edit'] : [`central edit${plural(transitions)}`, ...transitions]),
    ...(writes.length === 0 ? ['nothing to reconcile: derived files already agree'] : ['would reconcile', ...writes]),
  ].join('\n');
}

/**
 * VERSR-02: a package of a previous generation (`generations.<family>.previous.path`) is a frozen copy (R-04): its
 * central version may only be set to its package.json version.
 */
function refusePreviousGeneration(
  previous: readonly string[],
  frozenVersions: ReadonlyMap<string, string | undefined>,
  transitions: readonly CentralTransition[],
): void {
  const refused = transitions.flatMap(({ key, to }) => {
    if (!frozenVersions.has(key)) return [];
    const version = frozenVersions.get(key);
    if (to === version) return [];
    const folder = previous.find((path) => isUnder(path, key));
    return [
      `${key} is in ${String(folder)}, a previous generation: set its ${VERSIONS_FILE} value to its package.json version, ${String(version)}`,
    ];
  });
  if (refused.length > 0) throw new Error(`version apply: ${refused.join('\n  ')}`);
}

/**
 * VERSR-04: no central version below the highest release on its line that HEAD reaches, whatever --allow-downgrade
 * says: every central version outside a previous generation, changed or committed. Without the release tags, the
 * comparison with HEAD stands alone.
 */
function refuseBelowRelease(
  workspaceRoot: string,
  versions: VersionsFile,
  frozenVersions: ReadonlyMap<string, string | undefined>,
  git: GitRunner,
): readonly string[] {
  const reason = tagsNotFetched(workspaceRoot, git);
  if (reason !== undefined) {
    return [
      `${reason}, so no central version was judged against its releases (VERSR-04): run ` +
        '`check --rule VERSR-04` where the tags are fetched',
    ];
  }
  const judged = Object.entries(versions.packages).filter(([key]) => !frozenVersions.has(key));
  const refused = judged.flatMap(([key, to]) => {
    const parsed = parseVersion(to);
    if (parsed === undefined) return [];
    const line = `${String(parsed.major)}.${String(parsed.minor)}`;
    const below = releasesOf(workspaceRoot, key, { reachable: true, line, git })
      .map((release) => ({ release, parsed: parseVersion(release)! }))
      .filter((release) => compareVersions(parsed, release.parsed) < 0)
      .sort((left, right) => compareVersions(left.parsed, right.parsed))
      .at(-1);
    return below === undefined
      ? []
      : [`${key} at ${to} is below its release ${below.release}; --allow-downgrade does not lift this (VERSR-04)`];
  });
  if (refused.length > 0) throw new Error(`version apply: ${refused.join('\n  ')}`);
  return [];
}

/** Classify, validate the graph, diff against HEAD, plan. Throws rather than planning on a dirty tree. */
export function planVersionApply(
  workspaceRoot: string,
  manifest: NpmManifest,
  allowDowngrade = false,
  git: GitRunner = runGit,
): ApplyPlan {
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
      `version apply: ${VERSIONS_FILE} is not a valid graph:\n  ${graph.map((v) => v.message).join('\n  ')}`,
    );
  }
  const packages = loadPackages(workspaceRoot, manifest);
  const previous = previousGenerationFolders(manifest);
  const frozenVersions = new Map(
    packages
      .filter((pkg) => previous.some((folder) => isUnder(folder, pkg.key)))
      .map((pkg) => [pkg.key, pkg.packageJson.version] as const),
  );
  const transitions =
    state.kind === 'central-edit'
      ? centralDiffAgainstHead(workspaceRoot, versions, allowDowngrade, git, frozenVersions)
      : [];
  refusePreviousGeneration(previous, frozenVersions, transitions);
  const notes = refuseBelowRelease(workspaceRoot, versions, frozenVersions, git);
  return {
    transitions,
    notes,
    writes: outsideFolders(
      workspaceRoot,
      previous,
      planDerivedWrites(
        workspaceRoot,
        packages,
        versions,
        readInstallationLocks(workspaceRoot, packages),
        readGeneratedVersions(packages),
        readConsumerLockPins(packages, versions),
      ),
    ),
  };
}

/** VERSR-02: a previous generation is a frozen copy (R-04): no write lands inside its folder. */
function outsideFolders(
  workspaceRoot: string,
  folders: readonly string[],
  writes: readonly DerivedWrite[],
): readonly DerivedWrite[] {
  return writes.filter((write) => {
    const path = `./${relative(workspaceRoot, resolve(workspaceRoot, write.path))}`;
    return !folders.some((folder) => isUnder(folder, path));
  });
}

/** Registry guard: a changed npm-distributed version must not already be on npmjs.com. A registry failure refuses too. */
export async function guardNpmjs(
  transitions: readonly CentralTransition[],
  packages: readonly LoadedPackage[],
  fetchRegistry: RegistryFetch,
): Promise<void> {
  for (const transition of transitions) {
    const pkg = packages.find((candidate) => candidate.key === transition.key);
    if (pkg === undefined || !isNpmPublished(pkg.inventory)) continue;
    const name = pkg.packageJson.name ?? transition.key;
    const status = await npmjsStatus(name, transition.to, fetchRegistry);
    if (status.kind === 'published') throw new Error(`version apply: ${name}@${transition.to} is already on npmjs.com`);
    if (status.kind === 'error') throw new Error(`version apply: cannot ask npmjs.com about ${name}: ${status.detail}`);
  }
}

/**
 * Write the plan: package.json lines, generated version files and consumer lockfile pins, then one lockfile
 * refresh per root, each proven to change only its planned lines.
 */
export function applyPlan(
  workspaceRoot: string,
  manifest: NpmManifest,
  plan: ApplyPlan,
  npm: NpmRunner = runNpm,
  git: GitRunner = runGit,
): void {
  for (const write of plan.writes.filter(isPackageWrite)) writePackageVersion(join(workspaceRoot, write.path), write);
  for (const write of plan.writes.filter(isGeneratedWrite)) {
    writeGeneratedVersion(join(workspaceRoot, write.path), write);
  }
  for (const write of plan.writes.filter(isConsumerLockWrite)) {
    writeLockNodeVersion(join(workspaceRoot, write.path), write);
  }
  for (const lock of lockPaths(plan)) {
    assertUnchangedFromHead(workspaceRoot, lock, git);
    npm(LOCK_REFRESH, join(workspaceRoot, lock, '..'));
    assertLockDiffIsPlanned(workspaceRoot, lock, plan, git);
  }
  assertOnlyPlannedChanges(workspaceRoot, plan, git);
  const postflight = inspectVersions(workspaceRoot, manifest).violations;
  if (postflight.length > 0) {
    throw new Error(
      `version apply: derived files still disagree after writing:\n  ${postflight.map((v) => v.message).join('\n  ')}`,
    );
  }
}

/** Replace the one `"version": "<from>"` line by text, so the file's formatting survives untouched. */
export function writePackageVersion(file: string, write: DerivedWrite): void {
  const text = readFileSync(file, 'utf8');
  const line = new RegExp(`^(\\s*"version":\\s*")${escapeRegExp(write.from)}(")`, 'gm');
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
  const opening = new RegExp(`^(\\s*)${escapeRegExp(JSON.stringify(node))}: \\{$`);
  const starts = lines.flatMap((line, index) => (opening.test(line) ? [index] : []));
  if (starts.length !== 1) {
    throw new Error(`${file}: expected exactly one entry ${JSON.stringify(node)}, found ${String(starts.length)}`);
  }
  const start = starts[0] ?? 0;
  const indent = opening.exec(lines[start] ?? '')?.[1] ?? '';
  const end = lines.findIndex(
    (line, index) => index > start && /^\s*\},?$/.test(line) && line.startsWith(`${indent}}`),
  );
  const versionLine = new RegExp(`^(${indent}\\s+"version":\\s*")${escapeRegExp(write.from)}(",?)$`);
  const hits = lines.flatMap((line, index) => (index > start && index < end && versionLine.test(line) ? [index] : []));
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

function isPackageWrite(write: DerivedWrite): boolean {
  return write.path.endsWith('package.json');
}

function isGeneratedWrite(write: DerivedWrite): boolean {
  return write.pattern !== undefined;
}

function isConsumerLockWrite(write: DerivedWrite): boolean {
  return write.lockNode !== undefined;
}

/** Installation-root lockfiles: every write that is not edited in place. */
function lockPaths(plan: ApplyPlan): readonly string[] {
  const refreshed = plan.writes.filter(
    (write) => !isPackageWrite(write) && !isGeneratedWrite(write) && !isConsumerLockWrite(write),
  );
  return [...new Set(refreshed.map((write) => write.path))];
}

// Refreshing a lock that already differs from HEAD would hide someone else's change inside this operation.
function assertUnchangedFromHead(workspaceRoot: string, lock: string, git: GitRunner): void {
  if (git(['diff', '--name-only', 'HEAD', '--', lock], workspaceRoot).trim() !== '') {
    throw new Error(`version apply: ${lock} already differs from HEAD; commit or restore it first`);
  }
}

// The lock's diff must be exactly the planned member version lines: the removed values are the `from`s,
// the added values the `to`s, and nothing else moved. Anything more is unrelated drift, which fails.
function assertLockDiffIsPlanned(workspaceRoot: string, lock: string, plan: ApplyPlan, git: GitRunner): void {
  const planned = plan.writes.filter((write) => write.path === lock);
  const changed = git(['diff', '--unified=0', '--', lock], workspaceRoot)
    .split('\n')
    .filter((line) => /^[-+][^-+]/.test(line));
  const values = (sign: string) =>
    changed
      .filter((line) => line.startsWith(sign))
      .map(versionValue)
      .sort();
  const expected = (pick: (write: DerivedWrite) => string) => planned.map(pick).sort();
  const asPlanned =
    changed.length === planned.length * 2 &&
    values('-').join(',') === expected((w) => w.from).join(',') &&
    values('+').join(',') === expected((w) => w.to).join(',');
  if (!asPlanned) {
    throw new Error(`version apply: ${lock} changed beyond the planned version lines; inspect \`git diff -- ${lock}\``);
  }
}

function versionValue(diffLine: string): string {
  return /"version":\s*"([^"]+)"/.exec(diffLine)?.[1] ?? diffLine;
}

// Everything modified in the workspace is the central file or a planned path; nothing else, nothing untracked.
function assertOnlyPlannedChanges(workspaceRoot: string, plan: ApplyPlan, git: GitRunner): void {
  const prefix = repoPrefix(workspaceRoot, git);
  const allowed = new Set([`${prefix}${VERSIONS_FILE}`, ...plan.writes.map((write) => `${prefix}${write.path}`)]);
  const stray = git(['status', '--porcelain', '--', '.'], workspaceRoot)
    .split('\n')
    .filter((line) => line !== '' && !allowed.has(line.slice(3)));
  if (stray.length > 0) throw new Error(`version apply: unplanned changes appeared:\n  ${stray.join('\n  ')}`);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// The workspace's path inside the repository ('sdk/'), which porcelain paths are relative to.
function repoPrefix(workspaceRoot: string, git: GitRunner): string {
  return git(['rev-parse', '--show-prefix'], workspaceRoot).trim();
}

function headVersions(workspaceRoot: string, git: GitRunner): Readonly<Record<string, string>> {
  const shown = git(['show', `HEAD:${repoPrefix(workspaceRoot, git)}${VERSIONS_FILE}`], workspaceRoot);
  return (JSON.parse(shown) as { packages?: Record<string, string> }).packages ?? {};
}

function increases(from: string, to: string): boolean {
  const [a, b] = [parseVersion(from), parseVersion(to)];
  return a !== undefined && b !== undefined && compareVersions(a, b) < 0;
}

function packageWrite(workspaceRoot: string, pkg: LoadedPackage, central: string): readonly DerivedWrite[] {
  const from = pkg.packageJson.version ?? '';
  if (from === central) return [];
  return [
    { path: relative(workspaceRoot, join(pkg.directory, 'package.json')), description: 'version', from, to: central },
  ];
}

// A file the pattern cannot read is refused at plan time, before anything is written: rewriting it blind
// would replace whatever the generator now emits.
function generatedWrite(
  workspaceRoot: string,
  pkg: LoadedPackage,
  { file, version }: GeneratedVersion,
  central: string,
): readonly DerivedWrite[] {
  if (file.packageKey !== pkg.key || version === central) return [];
  const path = relative(workspaceRoot, join(pkg.directory, file.path));
  if (version === undefined) {
    throw new Error(
      `version apply: ${path} embeds no version matching ${String(file.pattern)}; run ${file.regenerate}`,
    );
  }
  return [{ path, description: 'generated version', from: version, to: central, pattern: file.pattern }];
}

// A pin with no version has no line to edit; only regeneration can add one, so it is refused at plan time.
function consumerLockWrite(
  workspaceRoot: string,
  pkg: LoadedPackage,
  pin: ConsumerLockPin,
  central: string,
): readonly DerivedWrite[] {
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

function lockWrites(
  workspaceRoot: string,
  lock: InstallationLock,
  pkg: LoadedPackage,
  central: string,
): readonly DerivedWrite[] {
  return memberEntries(lock, pkg.directory)
    .filter(([, entry]) => entry.version !== central)
    .map(([path, entry]) => ({
      path: relative(workspaceRoot, join(lock.rootDirectory, 'package-lock.json')),
      description: `${path} version`,
      from: entry.version ?? '',
      to: central,
    }));
}

function plural(items: readonly unknown[]): string {
  return items.length === 1 ? '' : 's';
}
