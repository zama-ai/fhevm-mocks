// The destinations of a distribution entry (DISTD-02), read over the network, and the renders (DISTD-06) they are
// compared with. Everything here only reads: npmjs.com and soldeer.xyz through their public HTTP APIs, GitHub
// through `git ls-remote` and a fetch into a temporary bare repository, never with a credential. Nothing is written
// to this repository, to npm, to Soldeer or to GitHub.

import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

/** Files by path relative to the payload folder, `/` separated. */
export type FileSet = ReadonlyMap<string, Buffer>;

export const NPMJS_REGISTRY = 'https://registry.npmjs.org';
export const SOLDEER_API = 'https://api.soldeer.xyz/api/v1';

/** One version npm serves: where its tarball is, and the integrity npm records for it. */
export type NpmVersion = { readonly tarball: string; readonly integrity: string };

/** One revision soldeer.xyz lists for a project. */
export type SoldeerRevision = { readonly version: string; readonly url: string; readonly deleted: boolean };

/** What a destination answered: found, absent (the registry says so), or a read that failed (thrown). */
export type Found<T> =
  { readonly kind: 'found'; readonly value: T } | { readonly kind: 'absent'; readonly why: string };

/** A fetched copy of a GitHub repository: a bare repository in a temporary folder, removed by `dispose`. */
export type FetchedRepository = {
  readonly git: (args: readonly string[]) => string;
  /** Its refs, by full name; a tag peeled to its commit. */
  readonly refs: ReadonlyMap<string, string>;
  readonly dispose: () => void;
};

/** The network, injected so that the offline suite never reaches it. */
export type DestinationReaders = {
  readonly npmVersions: (name: string) => Promise<Found<ReadonlyMap<string, NpmVersion>>>;
  readonly download: (url: string) => Promise<Buffer>;
  readonly soldeerRevisions: (project: string) => Promise<Found<readonly SoldeerRevision[]>>;
  /** `git ls-remote` without credentials: the refs, or absent when the repository cannot be read anonymously. */
  readonly gitRefs: (repository: string) => Promise<Found<ReadonlyMap<string, string>>>;
  readonly fetchRepository: (repository: string) => Promise<FetchedRepository>;
};

const TIMEOUT_MS = 30_000;

async function getJson(url: string): Promise<{ readonly status: number; readonly body: unknown }> {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`${url}: HTTP ${String(response.status)}, an answer that is not JSON`);
  }
  return { status: response.status, body };
}

/** npm's name in a registry URL: the whole name, URI-encoded, the scope's `@` kept. */
function registryPath(name: string): string {
  return encodeURIComponent(name).replace(/^%40/, '@');
}

/** The git environment of an anonymous read: no prompt, no credential helper, no askpass. */
const ANONYMOUS_GIT_ENV = {
  ...process.env,
  GIT_TERMINAL_PROMPT: '0',
  GIT_ASKPASS: 'echo',
  SSH_ASKPASS: 'echo',
  GCM_INTERACTIVE: 'never',
};
const ANONYMOUS_GIT_CONFIG = ['-c', 'credential.helper=', '-c', 'core.askPass=echo'];

/** The refs `git ls-remote` prints, a tag peeled to its commit. */
export function parseLsRemote(output: string): ReadonlyMap<string, string> {
  const refs = new Map<string, string>();
  const peeled = new Map<string, string>();
  for (const line of output.split('\n')) {
    const [sha, ref] = line.trim().split(/\s+/);
    if (sha === undefined || ref === undefined) continue;
    if (ref.endsWith('^{}')) peeled.set(ref.slice(0, -3), sha);
    else refs.set(ref, sha);
  }
  for (const [ref, sha] of peeled) refs.set(ref, sha);
  return refs;
}

export const NETWORK_READERS: DestinationReaders = {
  async npmVersions(name) {
    const { status, body } = await getJson(`${NPMJS_REGISTRY}/${registryPath(name)}`);
    if (status === 404) return { kind: 'absent', why: `npmjs.com does not know ${name}` };
    if (status !== 200) throw new Error(`npmjs.com: HTTP ${String(status)} for ${name}`);
    const versions = new Map<string, NpmVersion>();
    const listed = (body as { versions?: Record<string, { dist?: { tarball?: string; integrity?: string } }> })
      .versions;
    for (const [version, meta] of Object.entries(listed ?? {})) {
      const tarball = meta.dist?.tarball;
      const integrity = meta.dist?.integrity;
      if (tarball !== undefined && integrity !== undefined) versions.set(version, { tarball, integrity });
    }
    return { kind: 'found', value: versions };
  },
  async download(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS * 4) });
    if (!response.ok) throw new Error(`${url}: HTTP ${String(response.status)}`);
    return Buffer.from(await response.arrayBuffer());
  },
  async soldeerRevisions(project) {
    const { status, body } = await getJson(`${SOLDEER_API}/revision?project_name=${encodeURIComponent(project)}`);
    const message = (body as { message?: string }).message;
    if (status === 404 && message === 'Project not found') {
      return { kind: 'absent', why: `soldeer.xyz does not know the project ${project}` };
    }
    if (status === 404 && message === 'No revisions found') return { kind: 'found', value: [] };
    if (status !== 200) throw new Error(`soldeer.xyz: HTTP ${String(status)} for ${project}: ${message ?? ''}`);
    const data = (body as { data?: readonly { version?: string; url?: string; deleted?: boolean }[] }).data ?? [];
    return {
      kind: 'found',
      value: data.map((revision) => ({
        version: revision.version ?? '',
        url: revision.url ?? '',
        deleted: revision.deleted === true,
      })),
    };
  },
  async gitRefs(repository) {
    const result = spawnSync('git', [...ANONYMOUS_GIT_CONFIG, 'ls-remote', repository], {
      encoding: 'utf8',
      env: ANONYMOUS_GIT_ENV,
      timeout: TIMEOUT_MS * 2,
    });
    if (result.status === 0) return { kind: 'found', value: parseLsRemote(result.stdout) };
    const error = `${result.stderr}`.trim();
    // GitHub answers an unknown or private repository with an authentication request, refused here.
    if (/not found|could not read Username|Authentication failed|terminal prompts disabled/i.test(error)) {
      return { kind: 'absent', why: `${repository} cannot be read without credentials: ${error.split('\n')[0] ?? ''}` };
    }
    throw new Error(`git ls-remote ${repository}: ${error || `exit ${String(result.status)}`}`);
  },
  async fetchRepository(repository) {
    const directory = mkdtempSync(join(tmpdir(), 'fhevm-npm-destination-'));
    const git = (args: readonly string[]): string =>
      execFileSync('git', [...ANONYMOUS_GIT_CONFIG, ...args], {
        cwd: directory,
        encoding: 'utf8',
        env: ANONYMOUS_GIT_ENV,
        stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 64 * 1024 * 1024,
      });
    try {
      git(['init', '-q', '--bare']);
      git(['fetch', '-q', '--no-tags', repository, '+refs/heads/*:refs/heads/*', '+refs/tags/*:refs/tags/*']);
      const refs = parseLsRemote(git(['show-ref', '--dereference']).replace(/^(\S+) (\S+)$/gm, '$1\t$2'));
      return { git, refs, dispose: () => rmSync(directory, { recursive: true, force: true }) };
    } catch (error) {
      rmSync(directory, { recursive: true, force: true });
      throw error;
    }
  },
};

/** npm's integrity for these bytes: `sha512-` and the base64 digest. */
export function sha512Integrity(bytes: Buffer): string {
  return `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
}

/** Every regular file below a directory, by `/`-separated relative path. */
export function readTree(directory: string): FileSet {
  const files = new Map<string, Buffer>();
  const visit = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) files.set(relative(directory, path).split('\\').join('/'), readFileSync(path));
    }
  };
  visit(directory);
  return files;
}

/** In a scratch folder removed afterwards. */
function withScratch<T>(prefix: string, use: (scratch: string) => T): T {
  const scratch = mkdtempSync(join(tmpdir(), prefix));
  try {
    return use(scratch);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** The files of an npm tarball, `package/` stripped. */
export function unpackTarball(bytes: Buffer): FileSet {
  return withScratch('fhevm-npm-tgz-', (scratch) => {
    writeFileSync(join(scratch, 'npm.tgz'), bytes);
    mkdirSync(join(scratch, 'out'));
    execFileSync('tar', ['-xzf', join(scratch, 'npm.tgz'), '-C', join(scratch, 'out')], { stdio: 'pipe' });
    return readTree(join(scratch, 'out', 'package'));
  });
}

/** The files of a Soldeer zip, at its root. */
export function unpackZip(bytes: Buffer): FileSet {
  return withScratch('fhevm-npm-zip-', (scratch) => {
    writeFileSync(join(scratch, 'soldeer.zip'), bytes);
    mkdirSync(join(scratch, 'out'));
    execFileSync('unzip', ['-q', join(scratch, 'soldeer.zip'), '-d', join(scratch, 'out')], { stdio: 'pipe' });
    return readTree(join(scratch, 'out'));
  });
}

/** The workspace root's prefix in its repository, as VERSD-04 reads it; `''` at the top. */
export function workspacePrefix(workspaceRoot: string): string {
  return execFileSync('git', ['rev-parse', '--show-prefix'], { cwd: workspaceRoot, encoding: 'utf8' }).trim();
}

/** A key's path in the repository: the workspace prefix, then the key without its `./`. */
export function repositoryPath(workspaceRoot: string, key: string): string {
  return `${workspacePrefix(workspaceRoot)}${key.replace(/^\.\//, '')}`;
}

/** The tree object of a key at a commit: equal trees are equal files (the `tree` render of DISTD-06). */
export function treeOf(workspaceRoot: string, key: string, commit: string): string {
  return execFileSync('git', ['rev-parse', `${commit}:${repositoryPath(workspaceRoot, key)}`], {
    cwd: workspaceRoot,
    encoding: 'utf8',
  }).trim();
}

/** The tracked files of a key at a commit, through `git archive`: the `soldeer` and `tree` renders of DISTD-06. */
export function trackedFiles(workspaceRoot: string, key: string, commit: string): FileSet {
  return withScratch('fhevm-npm-tracked-', (scratch) => {
    const archive = join(scratch, 'git.tar');
    execFileSync('git', ['archive', '--output', archive, `${commit}:${repositoryPath(workspaceRoot, key)}`], {
      cwd: workspaceRoot,
      stdio: 'pipe',
    });
    mkdirSync(join(scratch, 'tree'));
    execFileSync('tar', ['-xf', archive, '-C', join(scratch, 'tree')], { stdio: 'pipe' });
    return readTree(join(scratch, 'tree'));
  });
}

/** The `npm` render of a release, and which paths of npm's copy the render cannot decide. */
export type NpmRender = {
  readonly files: FileSet;
  /**
   * Those of the asked paths that the commit's own ignore files ignore: build output, which `publish pack` packs only
   * after the build the publish workflow runs first, and which a render of the bare commit therefore lacks.
   */
  readonly ignored: ReadonlySet<string>;
};

/**
 * The `npm` render of DISTD-06 for a commit: `publish pack`, run with the CLI of that commit, on the commit's tree
 * extracted with `git archive`, outside this repository. The CLI runs with this workspace's own `fhevm-npm`
 * dependencies; nothing is installed. A commit whose CLI cannot pack throws: not decided. `askIgnored`: the paths to
 * test against the commit's ignore files.
 */
export function npmRender(
  workspaceRoot: string,
  key: string,
  commit: string,
  askIgnored: readonly string[] = [],
): NpmRender {
  return withScratch('fhevm-npm-render-', (scratch) => {
    const tree = join(scratch, 'tree');
    mkdirSync(tree);
    const prefix = workspacePrefix(workspaceRoot);
    const archive = join(scratch, 'git.tar');
    execFileSync('git', ['archive', '--output', archive, prefix === '' ? commit : `${commit}:${prefix}`], {
      cwd: workspaceRoot,
      stdio: 'pipe',
    });
    execFileSync('tar', ['-xf', archive, '-C', tree], { stdio: 'pipe' });
    symlinkSync(join(workspaceRoot, 'fhevm-npm', 'node_modules'), join(tree, 'fhevm-npm', 'node_modules'));
    const out = join(scratch, 'out');
    const packed = spawnSync(
      process.execPath,
      [join(tree, 'fhevm-npm', 'fhevm-npm.ts'), 'publish', 'pack', key, '--out-dir', out],
      { cwd: tree, encoding: 'utf8' },
    );
    if (packed.status !== 0) {
      const reason = `${packed.stderr}`.trim().split('\n')[0] ?? '';
      throw new Error(`publish pack ${key} with the CLI of ${commit} failed: ${reason}`);
    }
    const tarball = `${packed.stdout}`.trim().split('\n').pop() ?? '';
    const files = unpackTarball(readFileSync(tarball));
    if (askIgnored.length === 0) return { files, ignored: new Set<string>() };
    // The commit's own ignore rules, read in a scratch repository on its extracted tree.
    execFileSync('git', ['init', '-q'], { cwd: tree, stdio: 'pipe' });
    const payload = key.replace(/^\.\//, '');
    const result = spawnSync('git', ['check-ignore', '--no-index', '--stdin'], {
      cwd: tree,
      input: askIgnored.map((path) => `${payload}/${path}`).join('\n'),
      encoding: 'utf8',
    });
    const ignored = new Set(
      `${result.stdout}`
        .split('\n')
        .filter(Boolean)
        .map((path) => path.slice(payload.length + 1)),
    );
    return { files, ignored };
  });
}
