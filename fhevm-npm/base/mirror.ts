// The mirroring engine, one-way (MODEL 10): `mirror <step> <key> (<tag> | --all)`, the port of
// scripts/forge-mirror.sh. Every argument that differs between payloads comes from the manifest entry's
// `distribution.git` (10.1), from the payload's package.json at the tag (10.2), or from an option of the run (10.3),
// never from a branch of code written for one payload.
//
// Each step checks that the steps before it are done, does one thing (or, with --dry-run, prints the write instead:
// `would` is the only gate), and checks its own result. Every step reads the destination first and skips what is
// done, so a failed run resumes where it stopped. The same tag on the same parent gives the same commit: `verify`
// rebuilds and compares, the local preview and the release commit the destination's line holds alike. Only
// `publish` creates a tag. `main` moves the destination's main forward to its highest published release (10.4).
//
// Only `git.content.kind: tree` with `git.history.layout: lines` and `git.sync.mode: one-way` runs here; a two-way
// destination goes through `mirror import` and `check distribution git-sync` (two-way.ts). Before any step, the
// publish guard `can-publish --to git` (DISTD-15).

import { canPublish } from './distribution-guard.ts';
import { spawnSync } from 'node:child_process';

import type { NpmManifest } from '../manifest.ts';
import { inspectNpm, type DestinationInspection } from './checks/destinations.ts';
import { consumerTest, type ConsumerTestResult } from './consumer-test.ts';
import { parseLsRemote, repositoryPath } from './destinations.ts';
import { releaseBranch } from './distribution-guard.ts';
import { releaseRecords } from './releases.ts';
import { compareVersions, parseVersion } from './semver.ts';

export const MIRROR_STEPS = [
  'build',
  'verify',
  'test',
  'preview-push',
  'preview-test',
  'npm',
  'main',
  'push',
  'draft-release',
  'publish',
  'final-check',
  'status',
  'delete',
  'preview-delete',
] as const;

export type MirrorStep = (typeof MIRROR_STEPS)[number];

/** The options of a run (MODEL 10.3). */
export type MirrorOptions = {
  readonly dryRun: boolean;
  /** owner/name on GitHub; default: the entry's `git.repository`. The gh steps act on it. */
  readonly mirror?: string;
  /** A git URL instead of github.com/<mirror>, for tests; the gh steps then refuse the entry's own repository. */
  readonly remote?: string;
  /** The git remote of this repository where the preview goes and the source tag is checked. */
  readonly source: string;
  /** The line branch; default release/X.Y.x. */
  readonly branch?: string;
  readonly backfill: boolean;
  readonly mergePr: boolean;
};

export type ProcessResult = { readonly status: number | null; readonly stdout: string; readonly stderr: string };

/** The processes and the network, injected so that the offline suite reaches none of them. */
export type MirrorIo = {
  readonly run: (
    command: string,
    args: readonly string[],
    options: { readonly cwd: string; readonly env?: NodeJS.ProcessEnv },
  ) => ProcessResult;
  readonly onPath: (command: string) => boolean;
  readonly consumerTest: (from: string, commit: string, backfill: string | undefined) => ConsumerTestResult;
  /** DISTR-09 for one release of the key: npm serves it, equal to its render. */
  readonly npmCheck: (version: string) => Promise<DestinationInspection>;
  /** FHEVM_MIRROR_TOKEN: reaches only the git commands on the mirror's URL and gh, never an argument. */
  readonly token: string | undefined;
  readonly print: (line: string) => void;
};

export type MirrorInput = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly step: MirrorStep;
  readonly key: string;
  /** One release tag vX.Y.Z; absent with `all`. */
  readonly tag?: string;
  /** The releases of this branch's line from `git.history.since` (DISTD-08), lowest first; stops at a failure. */
  readonly all: boolean;
  readonly options: MirrorOptions;
};

/** A step that cannot go on: exit 1, with the reason. */
export class MirrorFailure extends Error {}

const RELEASE_TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const GITHUB_SLUG = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
/**
 * The README markers the consumer test reads (scripts/forge-consumer-test.sh): the quickstart, and the foundry.toml
 * of a forge install. A release whose README lacks one of them predates the markers, and needs a backfill (DISTI-09).
 */
const MARKERS = ['<!-- consumer-test: ', '<!-- consumer-test-forge: '] as const;

export function processIo(workspaceRoot: string, manifest: NpmManifest, key: string): MirrorIo {
  return {
    run(command, args, options) {
      const result = spawnSync(command, args, {
        cwd: options.cwd,
        env: { ...process.env, ...options.env },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 64 * 1024 * 1024,
      });
      if (result.error !== undefined) return { status: null, stdout: '', stderr: result.error.message };
      return { status: result.status, stdout: result.stdout, stderr: result.stderr };
    },
    onPath: (command) => spawnSync('sh', ['-c', `command -v ${command}`], { stdio: 'ignore' }).status === 0,
    consumerTest: (from, commit, backfill) =>
      consumerTest({
        workspaceRoot,
        manifest,
        key,
        from,
        commit,
        ...(backfill === undefined ? {} : { backfill }),
      }),
    npmCheck: (version) => inspectNpm(workspaceRoot, manifest, { keys: [key], release: version, workflows: false }),
    token: process.env['FHEVM_MIRROR_TOKEN'] === '' ? undefined : process.env['FHEVM_MIRROR_TOKEN'],
    print: (line) => console.log(line),
  };
}

/** `owner/name` of a GitHub URL (`https://github.com/o/n`, `git+https://github.com/o/n.git`), or undefined. */
export function githubSlug(url: string): string | undefined {
  const match = /github\.com[:/]([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(url);
  return match?.[1];
}

function normalizeKey(key: string): string {
  return key.startsWith('./') ? key : `./${key.replace(/^\/+/, '')}`;
}

function versionOrder(left: string, right: string): number {
  return compareVersions(parseVersion(left)!, parseVersion(right)!);
}

/** Runs the step for one tag, or for every release from `since`. 0: done; 1: a step failed. */
export async function runMirror(input: MirrorInput, io?: MirrorIo): Promise<0 | 1> {
  const key = normalizeKey(input.key);
  const effectiveIo = io ?? processIo(input.workspaceRoot, input.manifest, key);
  try {
    // The publish guard (DISTD-15) before any step: the manifest must name a git destination (DISTI-10).
    const refusals = canPublish({ manifest: input.manifest, key, to: 'git' });
    if (refusals.length > 0) throw new MirrorFailure(refusals.join('; '));
    const entry = mirrorEntry(input.manifest, key);
    const tags = input.all
      ? releasesOfThisLine(input.workspaceRoot, input.manifest, key, entry.since)
      : [input.tag ?? ''];
    if (input.all && tags.length === 0) {
      throw new MirrorFailure(`${key} has no release of this branch's line from ${entry.since ?? 'null'}`);
    }
    if (input.options.dryRun) effectiveIo.print('(dry run: nothing is written)');
    for (const tag of tags) {
      if (input.all) effectiveIo.print(`==> ${input.step} ${tag}`);
      const run = new MirrorRun(input.workspaceRoot, key, entry, tag, input.step, input.options, effectiveIo);
      await run.step();
    }
    return 0;
  } catch (error) {
    if (!(error instanceof MirrorFailure)) throw error;
    console.error(`mirror: ${error.message}`);
    return 1;
  }
}

type MirrorEntry = { readonly repository: string; readonly since: string | null; readonly npmFirst: boolean };

function mirrorEntry(manifest: NpmManifest, key: string): MirrorEntry {
  const distribution = manifest.packages[key]?.distribution;
  const git = distribution?.git;
  if (git === undefined) throw new MirrorFailure(`${key} has no git destination in npm-manifest.json`);
  if (git.content.kind !== 'tree' || git.history.layout !== 'lines' || git.sync.mode !== 'one-way') {
    throw new MirrorFailure(
      `${key}: the engine mirrors git.content.kind tree, layout lines, sync one-way only; ` +
        `${git.content.kind}/${git.history.layout}/${git.sync.mode}: a two-way destination goes through mirror import ` +
        'and check distribution git-sync',
    );
  }
  const slug = githubSlug(git.repository);
  if (slug === undefined) throw new MirrorFailure(`${key}: git.repository ${git.repository} is not on GitHub`);
  return { repository: slug, since: git.history.since, npmFirst: distribution?.npm?.release === 'here' };
}

/** Every release from `since`, lowest first: every line, for the read-only look at the whole destination. */
function releasesFromSince(workspaceRoot: string, key: string, since: string | null): readonly string[] {
  if (since === null) return [];
  return releaseRecords(workspaceRoot, key)
    .filter((release) => versionOrder(release.version, since) >= 0)
    .map((release) => release.tag);
}

/** The releases of `--all` (DISTD-08): those of this branch's release line, from `since`, lowest first. */
function releasesOfThisLine(
  workspaceRoot: string,
  manifest: NpmManifest,
  key: string,
  since: string | null,
): readonly string[] {
  const branch = releaseBranch(manifest);
  if (!('branch' in branch)) throw new MirrorFailure(`--all: no release line for this branch: ${branch.reason}`);
  const line = /^release\/(\d+\.\d+)\.x$/.exec(branch.branch)?.[1];
  return releasesFromSince(workspaceRoot, key, since).filter((tag) => tag.startsWith(`v${line ?? '?'}.`));
}

class MirrorRun {
  private readonly root: string;
  private readonly path: string;
  private readonly version: string;
  private readonly line: string;
  private readonly branch: string;
  private readonly mirror: string;
  private readonly url: string;
  private readonly preview: string;
  private readonly prBranch: string;
  private readonly releaseSha: string;
  private readonly releaseTree: string;
  private backfill: boolean;

  // The destination, read once per step by readMirror.
  private mirrorMain = '';
  private mirrorTip = '';
  private mirrorTipTree = '';
  private mirrorPr = '';
  private mirrorTag = '';
  private mirrorHighestTag = '';
  private mirrorRefs: ReadonlyMap<string, string> = new Map();
  private previewCommit = '';
  private previewParent = '';

  private readonly workspaceRoot: string;
  private readonly key: string;
  private readonly entry: MirrorEntry;
  private readonly tag: string;
  private readonly stepName: MirrorStep;
  private readonly options: MirrorOptions;
  private readonly io: MirrorIo;

  constructor(
    workspaceRoot: string,
    key: string,
    entry: MirrorEntry,
    tag: string,
    stepName: MirrorStep,
    options: MirrorOptions,
    io: MirrorIo,
  ) {
    this.workspaceRoot = workspaceRoot;
    this.key = key;
    this.entry = entry;
    this.tag = tag;
    this.stepName = stepName;
    this.options = options;
    this.io = io;
    const match = RELEASE_TAG.exec(tag);
    if (match === null) throw new MirrorFailure(`<tag> must be a release tag vX.Y.Z, got '${tag}'`);
    this.version = tag.slice(1);
    this.line = `${match[1]}.${match[2]}`;
    this.branch = options.branch ?? `release/${this.line}.x`;
    this.mirror = options.mirror ?? entry.repository;
    if (!GITHUB_SLUG.test(this.mirror)) throw new MirrorFailure(`--mirror must be owner/name, got '${this.mirror}'`);
    this.url = options.remote ?? `https://github.com/${this.mirror}.git`;
    this.preview = `forge-${tag}`;
    this.prBranch = `mirror-${tag}`;
    this.backfill = options.backfill;
    this.root = this.git(['rev-parse', '--show-toplevel'], { cwd: workspaceRoot });
    if (this.git(['check-ref-format', '--branch', this.branch], { ok: true }) === undefined) {
      throw new MirrorFailure(`--branch: '${this.branch}' is not a valid branch name`);
    }
    this.path = repositoryPath(workspaceRoot, key);
    // The tag is a release of the payload before any step runs (section 1): nothing is read from a remote first.
    this.releaseSha = this.git(['rev-parse', '-q', '--verify', `refs/tags/${tag}^{commit}`], { ok: true }) ?? '';
    if (this.releaseSha === '') throw new MirrorFailure(`no tag ${tag} here (git fetch --tags)`);
    this.releaseTree = this.git(['rev-parse', '-q', '--verify', `refs/tags/${tag}:${this.path}`], { ok: true }) ?? '';
    if (this.releaseTree === '') throw new MirrorFailure(`${tag} has no ${this.path}: not a release of ${key}`);
    if (this.packageJson(tag).version !== this.version) {
      throw new MirrorFailure(`${tag}:${this.path}/package.json is not version ${this.version}: not a release`);
    }
    if (entry.since === null || versionOrder(this.version, entry.since) < 0) {
      throw new MirrorFailure(`${tag} is before git.history.since (${entry.since ?? 'null'}) of ${key}`);
    }
  }

  async step(): Promise<void> {
    switch (this.stepName) {
      case 'build':
        return this.stepBuild();
      case 'verify':
        return this.stepVerify();
      case 'test':
        return this.stepTest();
      case 'preview-push':
        return this.stepPreviewPush();
      case 'preview-test':
        return this.stepPreviewTest();
      case 'npm':
        return this.requireNpmPublished().then(() => this.next(`'push ${this.tag}'`));
      case 'main':
        return this.stepMain();
      case 'push':
        return this.stepPush();
      case 'draft-release':
        return this.stepDraftRelease();
      case 'publish':
        return this.stepPublish();
      case 'final-check':
        return this.stepFinalCheck();
      case 'status':
        return this.stepStatus();
      case 'delete':
        return this.stepDelete();
      case 'preview-delete':
        return this.stepPreviewDelete();
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Output
  // ---------------------------------------------------------------------------------------------------------------

  private checked(text: string): void {
    this.io.print(`  ok: ${text}`);
  }

  private next(text: string): void {
    this.io.print(`next: ${text}`);
  }

  /** THE dry-run gate: run the write, or only print it. */
  private would(what: string, write: () => void): boolean {
    if (this.options.dryRun) {
      this.io.print(`DRY RUN, would: ${what}`);
      return false;
    }
    write();
    this.io.print(`${what}: done`);
    return true;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // git, gh and the token
  // ---------------------------------------------------------------------------------------------------------------

  /** git in this repository; the trimmed output. With `ok`, undefined on a failure instead of stopping. */
  private git(
    args: readonly string[],
    options: { readonly cwd?: string; readonly env?: NodeJS.ProcessEnv; readonly ok: true },
  ): string | undefined;
  private git(
    args: readonly string[],
    options?: { readonly cwd?: string; readonly env?: NodeJS.ProcessEnv; readonly ok?: false; readonly fail?: string },
  ): string;
  private git(
    args: readonly string[],
    options: {
      readonly cwd?: string;
      readonly env?: NodeJS.ProcessEnv;
      readonly ok?: boolean;
      readonly fail?: string;
    } = {},
  ): string | undefined {
    const result = this.io.run('git', args, {
      cwd: options.cwd ?? this.root,
      ...(options.env === undefined ? {} : { env: options.env }),
    });
    if (result.status === 0) return result.stdout.trim();
    if (options.ok === true) return undefined;
    throw new MirrorFailure(options.fail ?? `git ${args.join(' ')} failed: ${result.stderr.trim()}`);
  }

  /** The environment that gives the mirror's URL, and only it, the token: one Authorization header, never an argument. */
  private mirrorEnv(): NodeJS.ProcessEnv | undefined {
    if (this.io.token === undefined || !this.url.startsWith('https://github.com/')) return undefined;
    const basic = Buffer.from(`x-access-token:${this.io.token}`).toString('base64');
    return {
      GIT_CONFIG_COUNT: '2',
      GIT_CONFIG_KEY_0: `http.${this.url}.extraheader`,
      GIT_CONFIG_VALUE_0: '',
      GIT_CONFIG_KEY_1: `http.${this.url}.extraheader`,
      GIT_CONFIG_VALUE_1: `AUTHORIZATION: basic ${basic}`,
    };
  }

  private mirrorGit(args: readonly string[], fail: string): string {
    const env = this.mirrorEnv();
    return this.git(args, { fail, ...(env === undefined ? {} : { env }) });
  }

  private gh(args: readonly string[]): ProcessResult {
    return this.io.run('gh', args, {
      cwd: this.root,
      ...(this.io.token === undefined ? {} : { env: { GH_TOKEN: this.io.token } }),
    });
  }

  /** The gh steps: gh exists, and a test (--remote) never reaches the entry's own repository. */
  private requireGh(): void {
    if (!this.io.onPath('gh')) throw new MirrorFailure('this step needs the gh CLI');
    if (this.options.remote !== undefined && this.mirror === this.entry.repository) {
      throw new MirrorFailure(
        `--remote is for testing: this step uses gh on ${this.mirror}; name a test repository with --mirror`,
      );
    }
  }

  private listRefs(url: string): ReadonlyMap<string, string> {
    const output =
      url === this.url
        ? this.mirrorGit(['ls-remote', url], `cannot read ${url} (check your git credentials or FHEVM_MIRROR_TOKEN)`)
        : this.git(['ls-remote', url], { fail: `cannot read ${url} (check your git credentials)` });
    return parseLsRemote(output);
  }

  /** Fetch `ref` from `url`, and require it to still be `commit`. */
  private fetchCommit(url: string, ref: string, commit: string): void {
    const fail = `cannot fetch ${ref} from ${url}`;
    if (url === this.url) this.mirrorGit(['fetch', '-q', url, ref], fail);
    else this.git(['fetch', '-q', url, ref], { fail });
    if (this.git(['rev-parse', 'FETCH_HEAD^{commit}']) !== commit) {
      throw new MirrorFailure(`${ref} on ${url} moved while this step ran: run it again`);
    }
  }

  private sourceUrl(): string {
    return (
      this.git(['remote', 'get-url', this.options.source], { ok: true }) ??
      this.fail(`no git remote '${this.options.source}' (--source)`)
    );
  }

  private sourceSlug(): string {
    const url = this.sourceUrl();
    return githubSlug(url) ?? this.fail(`--source ${this.options.source} (${url}) is not a GitHub repository`);
  }

  private fail(message: string): never {
    throw new MirrorFailure(message);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The release line and its commits
  // ---------------------------------------------------------------------------------------------------------------

  private packageJson(tag: string): {
    readonly name?: string;
    readonly version?: string;
    readonly repository?: string | { readonly url?: string; readonly directory?: string };
  } {
    const text = this.git(['show', `refs/tags/${tag}:${this.path}/package.json`], { ok: true });
    if (text === undefined) return {};
    try {
      return JSON.parse(text) as ReturnType<MirrorRun['packageJson']>;
    } catch {
      return {};
    }
  }

  /** The releases of the line of the tag, from `since`, lowest first. */
  private lineReleases(): readonly string[] {
    return releasesFromSince(this.workspaceRoot, this.key, this.entry.since).filter((tag) =>
      tag.startsWith(`v${this.line}.`),
    );
  }

  /** The release of the line just before the tag; '' for the line's first. */
  private previousRelease(): string {
    let previous = '';
    for (const tag of this.lineReleases()) {
      if (tag === this.tag) break;
      previous = tag;
    }
    return previous;
  }

  private tagTree(tag: string): string {
    return this.git(['rev-parse', `refs/tags/${tag}:${this.path}`]);
  }

  private treeOf(commit: string): string {
    return this.git(['rev-parse', `${commit}^{tree}`]);
  }

  private parentsOf(commit: string): readonly string[] {
    return this.git(['log', '-1', '--format=%P', commit]).split(' ').filter(Boolean);
  }

  /**
   * The release commit of the tag on `parent`, the same every time (MODEL 10.2): the payload's tree; the subject is
   * the package name and the version, the body names the source folder, repository, tag and commit, as the package's
   * package.json names them; author, committer (the author) and dates come from the tag's commit.
   */
  private buildCommit(tag: string, parent: string): string {
    const source = this.git(['rev-parse', `refs/tags/${tag}^{commit}`]);
    const pkg = this.packageJson(tag);
    const repository = typeof pkg.repository === 'string' ? { url: pkg.repository } : (pkg.repository ?? {});
    const slug = repository.url === undefined ? undefined : githubSlug(repository.url);
    if (pkg.name === undefined || slug === undefined) {
      throw new MirrorFailure(`${tag}:${this.path}/package.json names no package, or no GitHub repository`);
    }
    const directory = repository.directory ?? this.path;
    const field = (format: string): string => this.git(['log', '-1', `--format=${format}`, source]);
    // The committer is the AUTHOR: a release merged on GitHub has the committer GitHub, whose signature a rebuilt
    // commit cannot carry.
    const env = {
      GIT_AUTHOR_NAME: field('%an'),
      GIT_AUTHOR_EMAIL: field('%ae'),
      GIT_AUTHOR_DATE: field('%aI'),
      GIT_COMMITTER_NAME: field('%an'),
      GIT_COMMITTER_EMAIL: field('%ae'),
      GIT_COMMITTER_DATE: field('%cI'),
    };
    return this.git(
      [
        'commit-tree',
        this.tagTree(tag),
        ...(parent === '' ? [] : ['-p', parent]),
        '-m',
        `${pkg.name} ${tag.slice(1)}`,
        '-m',
        `${directory} of ${slug} ${tag} (${source}).`,
      ],
      { env },
    );
  }

  /** True if `commit` is exactly what build makes for `tag` on its own parent. */
  private isBuildOf(commit: string, tag: string): boolean {
    const parents = this.parentsOf(commit);
    if (parents.length > 1) return false;
    return this.buildCommit(tag, parents[0] ?? '') === commit;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------------------------------------------

  private readMirror(): void {
    const refs = this.listRefs(this.url);
    this.mirrorRefs = refs;
    this.mirrorMain = refs.get('refs/heads/main') ?? '';
    this.mirrorTip = refs.get(`refs/heads/${this.branch}`) ?? '';
    this.mirrorPr = refs.get(`refs/heads/${this.prBranch}`) ?? '';
    this.mirrorTag = refTarget(refs, `refs/tags/${this.tag}`);
    this.mirrorHighestTag = highestReleaseTag(refs);
    this.mirrorTipTree = '';
    if (this.mirrorTip !== '') {
      this.fetchCommit(this.url, `refs/heads/${this.branch}`, this.mirrorTip);
      this.mirrorTipTree = this.treeOf(this.mirrorTip);
    }
  }

  private readPreview(): void {
    this.previewCommit = this.git(['rev-parse', '-q', '--verify', `refs/heads/${this.preview}`], { ok: true }) ?? '';
    if (this.previewCommit === '')
      throw new MirrorFailure(`no local branch ${this.preview}: run 'build ${this.tag}' first`);
    if (!this.isBuildOf(this.previewCommit, this.tag)) {
      throw new MirrorFailure(
        `${this.preview} is not what build makes for ${this.tag}: look at it, delete it, and build it again`,
      );
    }
    this.previewParent = this.parentsOf(this.previewCommit)[0] ?? '';
    this.checked(
      `${this.preview} = ${this.previewCommit} is the build of ${this.tag} on ${this.previewParent || 'no parent'}`,
    );
  }

  /** The release on gh: `draft` true|false and its target, or undefined when there is none. */
  private readReleaseView(): { readonly draft: boolean; readonly target: string } | undefined {
    const result = this.gh([
      'release',
      'view',
      this.tag,
      '--repo',
      this.mirror,
      '--json',
      'isDraft,targetCommitish',
      '--jq',
      '"\\(.isDraft) \\(.targetCommitish)"',
    ]);
    if (result.status !== 0) {
      if (`${result.stdout}${result.stderr}`.includes('release not found')) return undefined;
      throw new MirrorFailure(`cannot read the release ${this.tag} on ${this.mirror}: ${result.stderr.trim()}`);
    }
    const [draft, target] = result.stdout.trim().split(' ');
    return { draft: draft === 'true', target: target ?? '' };
  }

  /** The commit of the line (first-parent history) that holds the tag; '' if none. */
  private releaseCommitOnLine(): string {
    if (this.mirrorTip === '') return '';
    for (const commit of this.git(['rev-list', '--first-parent', this.mirrorTip]).split('\n').filter(Boolean)) {
      if (this.treeOf(commit) === this.releaseTree) return commit;
    }
    return '';
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Checks shared by several steps
  // ---------------------------------------------------------------------------------------------------------------

  private requireSourceTag(): void {
    const there = refTarget(this.listRefs(this.sourceUrl()), `refs/tags/${this.tag}`);
    if (there !== this.releaseSha) {
      throw new MirrorFailure(
        `${this.tag} here is ${this.releaseSha}, but on ${this.options.source} it is '${there || 'absent'}'`,
      );
    }
    this.checked(`${this.tag} = ${this.releaseSha} here and on ${this.options.source}`);
  }

  /** npm first (MODEL 10.1): with `npm.release: here`, nothing is written for a version npm does not serve. */
  private async requireNpmPublished(): Promise<void> {
    if (!this.entry.npmFirst) {
      this.checked(`${this.key} is not published to npm: no npm check`);
      return;
    }
    const inspection = await this.io.npmCheck(this.version);
    for (const violation of inspection.violations) this.io.print(`  ${violation.message}`);
    for (const reason of inspection.undecided) this.io.print(`  not decided: ${reason}`);
    if (inspection.violations.length > 0 || inspection.undecided.length > 0) {
      throw new MirrorFailure(
        `npm does not serve ${this.key} ${this.version} equal to its render (DISTR-09), or it cannot be decided: ` +
          'nothing was written',
      );
    }
    this.checked(`npm serves ${this.key} ${this.version}, equal to its render`);
  }

  /** Given, or automatic for a release older than the first whose README has the markers; otherwise required. */
  private chooseBackfill(): void {
    if (this.backfill) return;
    if (this.hasMarkers(this.tag)) return;
    const first = this.lineReleasesAll().find((tag) => this.hasMarkers(tag));
    if (first !== undefined && versionOrder(this.version, first.slice(1)) > 0) {
      throw new MirrorFailure(
        `the README of ${this.tag} lacks a consumer-test marker that ${first}'s has: give --backfill if that is intended`,
      );
    }
    this.backfill = true;
    this.io.print(`  note: ${this.tag} predates the consumer-test markers: the consumer test runs with --backfill`);
  }

  private lineReleasesAll(): readonly string[] {
    return releasesFromSince(this.workspaceRoot, this.key, this.entry.since);
  }

  private hasMarkers(tag: string): boolean {
    const readme = this.readme(tag);
    return MARKERS.every((marker) => readme.includes(marker));
  }

  private readme(tag: string): string {
    return this.git(['show', `refs/tags/${tag}:${this.path}/README.md`], { ok: true }) ?? '';
  }

  private runConsumerTest(from: string, commit: string): void {
    this.chooseBackfill();
    this.io.print(`==> consumer test of ${commit} from ${from}`);
    const result = this.io.consumerTest(from, commit, this.backfill ? this.tag : undefined);
    for (const line of result.lines) this.io.print(`  ${line}`);
    if (result.exitCode !== 0) throw new MirrorFailure(`the consumer test failed on ${commit}`);
    this.checked(`consumer test of ${commit} from ${from}`);
  }

  private requireTagFreeOrAt(commit: string): void {
    if (this.mirrorTag !== '' && this.mirrorTag !== commit) {
      throw new MirrorFailure(
        `the mirror already has the tag ${this.tag} on ${this.mirrorTag}, not on ${commit}: a tag can't be moved`,
      );
    }
  }

  private requireReleaseOnLine(): string {
    if (this.mirrorTip === '')
      throw new MirrorFailure(`the mirror has no ${this.branch}: run 'push ${this.tag}' first`);
    const commit = this.releaseCommitOnLine();
    if (commit === '') {
      throw new MirrorFailure(
        `${this.branch} (${this.mirrorTip}) does not hold ${this.tag}: run 'push ${this.tag}' (and merge its PR) first`,
      );
    }
    return commit;
  }

  private requireMirrorBranchAt(branch: string, commit: string): void {
    if (this.listRefs(this.url).get(`refs/heads/${branch}`) !== commit) {
      throw new MirrorFailure(`the mirror does not show ${branch} = ${commit} after the push`);
    }
    this.checked(`the mirror has ${branch} = ${commit}`);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Steps: the preview
  // ---------------------------------------------------------------------------------------------------------------

  private stepBuild(): void {
    if (this.git(['rev-parse', '-q', '--verify', `refs/heads/${this.preview}`], { ok: true }) !== undefined) {
      throw new MirrorFailure(`branch ${this.preview} already exists: run 'delete ${this.tag}' first`);
    }
    this.readMirror();
    const previous = this.previousRelease();
    const onLine = this.releaseCommitOnLine();
    if (onLine !== '') {
      throw new MirrorFailure(`${this.branch} already holds ${this.tag} (at ${onLine}): nothing to build`);
    }
    let parent = '';
    if (this.mirrorTip === '') {
      if (previous !== '') {
        throw new MirrorFailure(`${this.branch} is not on the mirror yet: mirror its first release before ${this.tag}`);
      }
    } else {
      if (previous === '' || this.mirrorTipTree !== this.tagTree(previous)) {
        throw new MirrorFailure(
          `${this.branch} (${this.mirrorTip}) does not hold ${previous || 'the previous release'}: mirror the releases in order`,
        );
      }
      parent = this.mirrorTip;
    }
    const commit = this.buildCommit(this.tag, parent);
    this.io.print(`${this.tag} → ${commit} (tree ${this.treeOf(commit)}) on ${parent || 'no parent'}`);
    this.would(`create ${this.preview} at ${commit}`, () => this.git(['branch', this.preview, commit]));
    this.next(`look at ${this.preview}, then 'test ${this.tag}'`);
  }

  /**
   * Read-only: the local preview, if there is one, is exactly what build makes; and the release commit the mirror's
   * line holds, if it holds the tag, is too, on the line's commit before it (MODEL 10.4: verify rebuilds and
   * compares). A later release arrives through a merge commit, whose second parent is the built commit.
   */
  private stepVerify(): void {
    let verified = false;
    if (this.git(['rev-parse', '-q', '--verify', `refs/heads/${this.preview}`], { ok: true }) !== undefined) {
      this.readPreview();
      verified = true;
    }
    this.readMirror();
    const onLine = this.releaseCommitOnLine();
    if (onLine !== '') {
      const parents = this.parentsOf(onLine);
      const built = parents.length === 2 ? parents[1]! : onLine;
      const expectedParent = parents.length === 2 ? parents[0]! : (parents[0] ?? '');
      const previous = this.previousRelease();
      if (this.treeOf(built) !== this.releaseTree) {
        throw new MirrorFailure(`${built} on ${this.branch} does not hold exactly ${this.path} of ${this.tag}`);
      }
      const rebuilt = this.buildCommit(this.tag, expectedParent);
      if (rebuilt !== built) {
        throw new MirrorFailure(
          `${this.branch} holds ${this.tag} at ${built}, but build makes ${rebuilt} on ${expectedParent || 'no parent'}`,
        );
      }
      // The line's first release has no parent; a later one is built on the commit that holds the release before.
      const parentHoldsPrevious =
        expectedParent === ''
          ? previous === ''
          : previous !== '' && this.treeOf(expectedParent) === this.tagTree(previous);
      if (!parentHoldsPrevious) {
        throw new MirrorFailure(
          `${built} is built on ${expectedParent || 'no parent'}, but the release before ${this.tag} is ` +
            `${previous || 'none'}`,
        );
      }
      if (this.mirrorTag !== '' && this.mirrorTag !== onLine) {
        throw new MirrorFailure(`the mirror's tag ${this.tag} is on ${this.mirrorTag}, not on ${onLine}`);
      }
      this.checked(
        `${this.branch} holds ${this.tag} at ${onLine}${built === onLine ? '' : ` (merge of ${built})`}: ` +
          `the build of ${this.tag} on ${expectedParent || 'no parent'}${this.mirrorTag === '' ? '' : ', tagged'}`,
      );
      verified = true;
    }
    if (!verified) {
      throw new MirrorFailure(
        `no local ${this.preview}, and ${this.branch} does not hold ${this.tag}: nothing to verify`,
      );
    }
    this.next(`'test ${this.tag}'`);
  }

  private stepTest(): void {
    this.readPreview();
    this.runConsumerTest(this.root, this.previewCommit);
    this.next(`'preview-push ${this.tag}' to look at it on GitHub, or 'push ${this.tag}'`);
  }

  private stepPreviewPush(): void {
    this.readPreview();
    const url = this.sourceUrl();
    const there = this.listRefs(url).get(`refs/heads/${this.preview}`) ?? '';
    if (there === this.previewCommit) {
      this.checked(`${this.options.source} already has ${this.preview} = ${this.previewCommit}`);
    } else {
      if (there !== '') {
        throw new MirrorFailure(
          `${this.options.source} has another ${this.preview} (${there}): run 'preview-delete ${this.tag}' first`,
        );
      }
      this.would(`push ${this.preview} to ${this.options.source}`, () =>
        this.git([
          'push',
          '-q',
          `--force-with-lease=refs/heads/${this.preview}:`,
          this.options.source,
          `${this.previewCommit}:refs/heads/${this.preview}`,
        ]),
      );
    }
    if (url.includes('github.com'))
      this.io.print(`  browse: https://github.com/${this.sourceSlug()}/tree/${this.preview}`);
    this.next(`'preview-test ${this.tag}'`);
  }

  private stepPreviewTest(): void {
    this.readPreview();
    const slug = this.sourceSlug();
    if (this.listRefs(this.sourceUrl()).get(`refs/heads/${this.preview}`) !== this.previewCommit) {
      throw new MirrorFailure(
        `${slug} has no ${this.preview} = ${this.previewCommit}: run 'preview-push ${this.tag}' first`,
      );
    }
    this.runConsumerTest(slug, this.previewCommit);
    this.next(`'push ${this.tag}'`);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Steps: main, push
  // ---------------------------------------------------------------------------------------------------------------

  /**
   * An empty mirror gets an empty main, its default branch. Otherwise main moves forward to the highest published
   * release (MODEL 10.4, owner 2026-12-17): only to a release higher than the one main holds, and only as a fast
   * forward, except from the empty commit an older run made, which holds no release.
   */
  private stepMain(): void {
    this.readMirror();
    if (this.mirrorMain === '') {
      if (this.mirrorRefs.size > 0) {
        throw new MirrorFailure('the mirror has refs but no main: its default branch is something else; ask an admin');
      }
      const empty = this.git(['hash-object', '-t', 'tree', '/dev/null']);
      const commit = this.git([
        'commit-tree',
        empty,
        '-m',
        'Initial commit',
        '-m',
        'The default branch of the mirror. Releases are on the release/X.Y.x branches and the vX.Y.Z tags.',
      ]);
      this.would(`push an empty main (${commit}) to ${this.url}`, () =>
        this.mirrorGit(
          ['push', '-q', '--force-with-lease=refs/heads/main:', this.url, `${commit}:refs/heads/main`],
          'cannot push main',
        ),
      );
      this.next(`'push ${this.tag}'`);
      return;
    }
    if (this.mirrorHighestTag === '') {
      this.checked(`the mirror has main = ${this.mirrorMain} and no published release yet: nothing to move`);
      return;
    }
    const target = refTarget(this.mirrorRefs, `refs/tags/${this.mirrorHighestTag}`);
    if (target === this.mirrorMain) {
      this.checked(`main = ${this.mirrorMain} holds the highest release ${this.mirrorHighestTag}: nothing to do`);
      return;
    }
    const highest = this.mirrorHighestTag;
    this.fetchCommit(this.url, 'refs/heads/main', this.mirrorMain);
    this.fetchCommit(this.url, `refs/tags/${highest}`, this.tagObject(highest));
    // The target is the release, on its line, before main points at it.
    const releaseTree = this.git(['rev-parse', '-q', '--verify', `refs/tags/${highest}:${this.path}`], { ok: true });
    if (releaseTree === undefined)
      throw new MirrorFailure(`no tag ${highest} here (git fetch --tags): main is not moved`);
    if (this.treeOf(target) !== releaseTree) {
      throw new MirrorFailure(
        `the mirror's tag ${highest} (${target}) does not hold exactly ${this.path} of ${highest}: main is not moved`,
      );
    }
    const highestMatch = RELEASE_TAG.exec(highest);
    const highestLine = `refs/heads/release/${highestMatch?.[1] ?? '?'}.${highestMatch?.[2] ?? '?'}.x`;
    const lineTip = this.mirrorRefs.get(highestLine) ?? '';
    if (lineTip === '')
      throw new MirrorFailure(`the mirror has no ${highestLine.slice('refs/heads/'.length)}: main is not moved`);
    this.fetchCommit(this.url, highestLine, lineTip);
    if (this.git(['merge-base', '--is-ancestor', target, lineTip], { ok: true }) === undefined) {
      throw new MirrorFailure(`the mirror's tag ${highest} (${target}) is not on its line: main is not moved`);
    }
    // Forward only (DISTR-11.4): a fast-forward; or a forced update, with a lease, from the empty first commit or
    // from an older release, onto the first release of a new line, which has no parent.
    const forward = this.git(['merge-base', '--is-ancestor', this.mirrorMain, target], { ok: true }) !== undefined;
    const emptyStart =
      this.parentsOf(this.mirrorMain).length === 0 &&
      this.treeOf(this.mirrorMain) === this.git(['hash-object', '-t', 'tree', '/dev/null']);
    const onRelease = [...this.mirrorRefs.keys()].some(
      (ref) => /^refs\/tags\/v\d+\.\d+\.\d+$/.test(ref) && refTarget(this.mirrorRefs, ref) === this.mirrorMain,
    );
    if (!forward && !emptyStart && !onRelease) {
      throw new MirrorFailure(
        `main (${this.mirrorMain}) is neither behind ${highest} (${target}), nor the empty first commit, nor a ` +
          'release: main only moves forward; look at it',
      );
    }
    this.would(
      `${forward ? 'fast-forward' : 'force, with a lease,'} main from ${this.mirrorMain} to ${highest} (${target})`,
      () =>
        this.mirrorGit(
          [
            'push',
            '-q',
            `--force-with-lease=refs/heads/main:${this.mirrorMain}`,
            this.url,
            `${target}:refs/heads/main`,
          ],
          'cannot push main',
        ),
    );
    if (!this.options.dryRun) this.requireMirrorBranchAt('main', target);
  }

  /** The commit a mirror's tag names (parseLsRemote peels it). */
  private tagObject(tag: string): string {
    return refTarget(this.mirrorRefs, `refs/tags/${tag}`);
  }

  private async stepPush(): Promise<void> {
    this.readPreview();
    this.requireSourceTag();
    await this.requireNpmPublished();
    this.readMirror();
    if (this.mirrorMain === '') throw new MirrorFailure(`the mirror has no main: run 'main ${this.tag}' first`);
    if (this.mirrorTip === '') {
      if (this.previewParent !== '') {
        throw new MirrorFailure(
          `${this.branch} is not on the mirror, but ${this.preview} has a parent: build it again`,
        );
      }
      this.runConsumerTest(this.root, this.previewCommit);
      const pushed = this.would(`push ${this.previewCommit} as the new branch ${this.branch}`, () =>
        this.mirrorGit(
          [
            'push',
            '-q',
            `--force-with-lease=refs/heads/${this.branch}:`,
            this.url,
            `${this.previewCommit}:refs/heads/${this.branch}`,
          ],
          `cannot push ${this.branch}`,
        ),
      );
      if (pushed) this.requireMirrorBranchAt(this.branch, this.previewCommit);
      this.next(`'draft-release ${this.tag}'`);
      return;
    }
    if (this.mirrorTipTree === this.releaseTree) {
      if (this.git(['merge-base', '--is-ancestor', this.previewCommit, this.mirrorTip], { ok: true }) === undefined) {
        throw new MirrorFailure(
          `${this.branch} holds ${this.tag}'s files, but not the tested commit ${this.previewCommit} (squash or rebase merge?)`,
        );
      }
      this.checked(`${this.branch} (${this.mirrorTip}) already holds ${this.tag}: nothing to push`);
      this.next(`'draft-release ${this.tag}'`);
      return;
    }
    if (this.previewParent !== this.mirrorTip) {
      throw new MirrorFailure(
        `${this.preview} is built on ${this.previewParent || 'nothing'}, but ${this.branch} is now at ${this.mirrorTip}: build it again`,
      );
    }
    this.runConsumerTest(this.root, this.previewCommit);
    const pushed = this.would(
      `push ${this.previewCommit} to ${this.prBranch} (lease: ${this.mirrorPr || 'must not exist'})`,
      () =>
        this.mirrorGit(
          [
            'push',
            '-q',
            `--force-with-lease=refs/heads/${this.prBranch}:${this.mirrorPr}`,
            this.url,
            `${this.previewCommit}:refs/heads/${this.prBranch}`,
          ],
          `cannot push ${this.prBranch}`,
        ),
    );
    if (pushed) this.requireMirrorBranchAt(this.prBranch, this.previewCommit);
    if (!this.options.mergePr) {
      this.next(
        `open a PR ${this.prBranch} → ${this.branch} on ${this.mirror}, merge it with a merge commit, then 'push ${this.tag}' again`,
      );
      return;
    }
    this.mergePrBranch();
  }

  private mergePrBranch(): void {
    this.requireGh();
    const pr = this.openPr();
    const merged = this.would(`merge ${pr} with a merge commit pinned to ${this.previewCommit}`, () => {
      const result = this.gh([
        'pr',
        'merge',
        pr,
        '--repo',
        this.mirror,
        '--merge',
        '--match-head-commit',
        this.previewCommit,
      ]);
      if (result.status !== 0) throw new MirrorFailure(`cannot merge ${pr}: ${result.stderr.trim()}`);
    });
    if (!merged) return;
    this.readMirror();
    if (this.mirrorTipTree !== this.releaseTree)
      throw new MirrorFailure(`${this.branch} does not hold ${this.tag} after merging ${pr}`);
    if (this.git(['merge-base', '--is-ancestor', this.previewCommit, this.mirrorTip], { ok: true }) === undefined) {
      throw new MirrorFailure(`${this.branch} does not contain the tested commit after merging ${pr}`);
    }
    this.checked(`${this.branch} = ${this.mirrorTip} holds ${this.tag}, with the tested commit`);
    this.next(`'draft-release ${this.tag}'`);
  }

  private openPr(): string {
    const list = this.gh([
      'pr',
      'list',
      '--repo',
      this.mirror,
      '--head',
      this.prBranch,
      '--base',
      this.branch,
      '--state',
      'open',
      '--json',
      'url',
      '--jq',
      '.[0].url // ""',
    ]);
    if (list.status !== 0) throw new MirrorFailure(`cannot list the PRs of ${this.mirror}`);
    const open = list.stdout.trim();
    if (open !== '') {
      this.checked(`reuse the open PR ${open}`);
      return open;
    }
    if (this.options.dryRun) {
      this.io.print(`DRY RUN, would: open the PR ${this.prBranch} → ${this.branch} on ${this.mirror}`);
      return '(the new PR)';
    }
    const body =
      `Mirror of ${this.packageJson(this.tag).name ?? this.key} ${this.version}: ${this.path} at ${this.tag} ` +
      `(${this.releaseSha}). Merge it with a merge commit, so the tested commit stays in the history unchanged.`;
    const created = this.gh([
      'pr',
      'create',
      '--repo',
      this.mirror,
      '--base',
      this.branch,
      '--head',
      this.prBranch,
      '--title',
      this.tag,
      '--body',
      body,
    ]);
    const url = created.stdout.trim().split('\n').at(-1) ?? '';
    if (created.status !== 0 || !url.startsWith('http')) {
      throw new MirrorFailure(`cannot open the PR ${this.prBranch} → ${this.branch} on ${this.mirror}`);
    }
    this.io.print(`open the PR ${url}: done`);
    return url;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Steps: the release
  // ---------------------------------------------------------------------------------------------------------------

  private async stepDraftRelease(): Promise<void> {
    this.requireGh();
    this.requireSourceTag();
    await this.requireNpmPublished();
    this.readMirror();
    const commit = this.requireReleaseOnLine();
    this.requireTagFreeOrAt(commit);
    const release = this.readReleaseView();
    if (release === undefined) {
      this.createDraftRelease(commit);
    } else if (release.target === commit || (!release.draft && this.mirrorTag === commit)) {
      this.checked(
        `release ${this.tag} on ${this.mirror} exists (draft=${release.draft}, on ${commit}): nothing to create`,
      );
    } else {
      throw new MirrorFailure(
        `release ${this.tag} on ${this.mirror} targets ${release.target}, not ${commit}: delete it and run this again`,
      );
    }
    this.next(`'publish ${this.tag}' (creates the tag ${this.tag} for good), or stop here and publish later`);
  }

  private createDraftRelease(commit: string): void {
    const name = this.packageJson(this.tag).name ?? this.key;
    const notes = [
      `Foundry release of \`${name}\` ${this.version}: the files of the package, for \`forge install\`.`,
      `    forge install ${this.mirror}@${this.tag}`,
      "Install the package's own dependencies in your project, and add its remappings; see the README.",
      `Source: ${this.path} at ${this.tag} (${this.releaseSha}).`,
    ].join('\n\n');
    this.io.print(`==> draft release ${this.tag} on ${this.mirror}, target ${commit}, title "${this.tag}", notes:`);
    for (const line of notes.split('\n')) this.io.print(`    | ${line}`);
    const created = this.would(`create the draft release ${this.tag} on ${this.mirror}`, () => {
      const result = this.gh([
        'release',
        'create',
        this.tag,
        '--repo',
        this.mirror,
        '--target',
        commit,
        '--title',
        this.tag,
        '--notes',
        notes,
        '--draft',
      ]);
      if (result.status !== 0) throw new MirrorFailure(`cannot create the draft release: ${result.stderr.trim()}`);
    });
    if (!created) return;
    const release = this.readReleaseView();
    if (release?.draft !== true || release.target !== commit) {
      throw new MirrorFailure(`release ${this.tag} on ${this.mirror} is not a draft targeting ${commit}`);
    }
    this.checked(`release ${this.tag} on ${this.mirror} is a draft targeting ${commit}; no tag was created`);
  }

  private async stepPublish(): Promise<void> {
    this.requireGh();
    this.requireSourceTag();
    await this.requireNpmPublished();
    this.readMirror();
    const commit = this.requireReleaseOnLine();
    this.requireTagFreeOrAt(commit);
    const release = this.readReleaseView();
    if (release === undefined)
      throw new MirrorFailure(`no release ${this.tag} on ${this.mirror}: run 'draft-release ${this.tag}' first`);
    if (!release.draft) {
      if (this.mirrorTag !== commit) {
        throw new MirrorFailure(
          `release ${this.tag} is published, but the tag is on '${this.mirrorTag || 'nothing'}', not ${commit}`,
        );
      }
      this.checked(`release ${this.tag} on ${this.mirror} is already published, tag on ${commit}: nothing to do`);
    } else {
      if (release.target !== commit) {
        throw new MirrorFailure(
          `the draft ${this.tag} targets ${release.target}, not ${commit}: delete it and draft it again`,
        );
      }
      // "Latest" goes to the highest version only: a patch of an older line must not take it.
      const latest = this.mirrorHighestTag === '' || versionOrder(this.version, this.mirrorHighestTag.slice(1)) >= 0;
      const published = this.would(
        `publish the release ${this.tag} (latest=${latest}), which creates the tag ${this.tag} on ${commit} for good`,
        () => {
          const result = this.gh([
            'release',
            'edit',
            this.tag,
            '--repo',
            this.mirror,
            '--draft=false',
            `--latest=${latest}`,
          ]);
          if (result.status !== 0) throw new MirrorFailure(`cannot publish the release: ${result.stderr.trim()}`);
        },
      );
      if (published) {
        this.readMirror();
        if (this.mirrorTag !== commit) {
          throw new MirrorFailure(
            `the mirror shows the tag ${this.tag} on '${this.mirrorTag || 'nothing'}', expected ${commit}`,
          );
        }
        if (this.readReleaseView()?.draft !== false)
          throw new MirrorFailure(`release ${this.tag} on ${this.mirror} is still a draft`);
        this.checked(`release ${this.tag} is published, and the mirror has the tag ${this.tag} = ${commit}`);
      }
    }
    this.next(`'main ${this.tag}', then 'final-check ${this.tag}'`);
  }

  private async stepFinalCheck(): Promise<void> {
    this.requireGh();
    await this.requireNpmPublished();
    this.readMirror();
    if (this.mirrorTag === '')
      throw new MirrorFailure(`no tag ${this.tag} on the mirror: run 'publish ${this.tag}' first`);
    if (this.mirrorTip === '') throw new MirrorFailure(`the mirror has no ${this.branch}`);
    this.fetchCommit(this.url, `refs/tags/${this.tag}`, this.tagObject(this.tag));
    if (this.treeOf(this.mirrorTag) !== this.releaseTree) {
      throw new MirrorFailure(
        `the mirror's tag ${this.tag} (${this.mirrorTag}) does not hold exactly ${this.path} of ${this.tag}`,
      );
    }
    this.checked(`the mirror's tag ${this.tag} = ${this.mirrorTag} holds exactly ${this.path} of ${this.tag}`);
    if (this.git(['merge-base', '--is-ancestor', this.mirrorTag, this.mirrorTip], { ok: true }) === undefined) {
      throw new MirrorFailure(`the mirror's tag ${this.tag} (${this.mirrorTag}) is not on ${this.branch}`);
    }
    this.checked(`the tag ${this.tag} is on ${this.branch}`);
    if (this.readReleaseView()?.draft !== false)
      throw new MirrorFailure(`release ${this.tag} on ${this.mirror} is not published`);
    this.checked(`release ${this.tag} on ${this.mirror} is published`);
    this.runConsumerTest(this.options.remote === undefined ? this.mirror : this.url, this.mirrorTag);
    this.next(`nothing: ${this.tag} is mirrored and published`);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Steps: status and deletes
  // ---------------------------------------------------------------------------------------------------------------

  private stepStatus(): void {
    const localPreview = this.git(['rev-parse', '-q', '--verify', `refs/heads/${this.preview}`], { ok: true }) ?? '';
    const there = this.listRefs(this.sourceUrl()).get(`refs/heads/${this.preview}`) ?? '';
    this.readMirror();
    const commit = this.releaseCommitOnLine();
    this.io.print(`release ${this.tag}: commit ${this.releaseSha}, ${this.path} tree ${this.releaseTree}`);
    this.io.print(`  preview:        local ${localPreview || 'none'}; on ${this.options.source} ${there || 'none'}`);
    const mainTarget =
      this.mirrorHighestTag === '' ? '' : refTarget(this.mirrorRefs, `refs/tags/${this.mirrorHighestTag}`);
    const mainHolds =
      mainTarget === ''
        ? ''
        : mainTarget === this.mirrorMain
          ? ` (the highest release ${this.mirrorHighestTag})`
          : ` (behind the highest release ${this.mirrorHighestTag}: run 'main ${this.tag}')`;
    this.io.print(`  mirror main:    ${this.mirrorMain || 'none'}${mainHolds}`);
    const line =
      this.mirrorTip === ''
        ? `no ${this.branch}`
        : commit !== ''
          ? `${this.branch} = ${this.mirrorTip} holds ${this.tag} at ${commit}`
          : `${this.branch} = ${this.mirrorTip} does not hold ${this.tag}${this.mirrorPr === '' ? '' : `; PR branch ${this.prBranch} = ${this.mirrorPr}`}`;
    this.io.print(`  mirror line:    ${line}`);
    this.io.print(`  mirror tag:     ${this.mirrorTag || 'none'}`);
    let release: { readonly draft: boolean; readonly target: string } | undefined;
    if (this.io.onPath('gh') && (this.options.remote === undefined || this.mirror !== this.entry.repository)) {
      release = this.readReleaseView();
      this.io.print(
        `  release:        ${release === undefined ? 'none' : `draft=${release.draft} target=${release.target}`}`,
      );
    }
    let next: string = 'build';
    if (this.mirrorMain === '') next = 'main';
    if (localPreview !== '') next = 'push';
    if (commit !== '') next = 'draft-release';
    if (release?.draft === true) next = 'publish';
    // After publish, final-check; main, when behind, is said on its own line above, so the order of the steps holds.
    if (this.mirrorTag !== '') next = 'final-check';
    this.next(`'${next} ${this.tag}'`);
  }

  private stepDelete(): void {
    const sha = this.git(['rev-parse', '-q', '--verify', `refs/heads/${this.preview}`], { ok: true });
    if (sha === undefined) {
      this.checked(`${this.preview} does not exist: nothing to delete`);
      return;
    }
    if (!this.isBuildOf(sha, this.tag)) {
      throw new MirrorFailure(`${this.preview} is not what build makes for ${this.tag}: refusing to delete it`);
    }
    this.would(`delete the local ${this.preview} (was ${sha})`, () => this.git(['branch', '-q', '-D', this.preview]));
  }

  private stepPreviewDelete(): void {
    const there = this.listRefs(this.sourceUrl()).get(`refs/heads/${this.preview}`) ?? '';
    if (there === '') {
      this.checked(`${this.options.source} has no ${this.preview}: nothing to delete`);
      return;
    }
    this.fetchCommit(this.options.source, `refs/heads/${this.preview}`, there);
    if (!this.isBuildOf(there, this.tag)) {
      throw new MirrorFailure(
        `${this.preview} on ${this.options.source} is not what build makes for ${this.tag}: refusing`,
      );
    }
    this.would(`delete ${this.preview} on ${this.options.source} (was ${there})`, () =>
      this.git([
        'push',
        '-q',
        `--force-with-lease=refs/heads/${this.preview}:${there}`,
        this.options.source,
        `:refs/heads/${this.preview}`,
      ]),
    );
  }
}

/** A ref's commit, a tag peeled to its commit; '' when absent. */
function refTarget(refs: ReadonlyMap<string, string>, ref: string): string {
  return refs.get(`${ref}^{}`) ?? refs.get(ref) ?? '';
}

/** The highest release tag vX.Y.Z a ref list holds; ''. */
function highestReleaseTag(refs: ReadonlyMap<string, string>): string {
  const tags = [...refs.keys()]
    .map((ref) => /^refs\/tags\/(v\d+\.\d+\.\d+)$/.exec(ref)?.[1])
    .filter((tag): tag is string => tag !== undefined && RELEASE_TAG.test(tag));
  tags.sort((left, right) => versionOrder(left.slice(1), right.slice(1)));
  return tags.at(-1) ?? '';
}
