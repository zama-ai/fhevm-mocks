import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { type FileSet, NETWORK_READERS, trackedFiles } from '../base/destinations.ts';
import {
  type Rendered,
  type TwoWaySources,
  comparedFiles,
  importInto,
  importTheirs,
  inspectGitSync,
  ownedChanges,
  recordBase,
  renderFiles,
  syncState,
} from '../base/two-way.ts';
import type { NpmManifest } from '../manifest.ts';
import { checkRuleReply } from '../commands/check-rule.ts';

// The two-way destination (DISTD-10/11, DISTR-12), offline: this repository is a local workspace, theirs a local bare
// repository read through the same fetch as GitHub's. Nothing reaches the network, nothing is written to theirs.

const KEY = './pkg';
const LINK = { field: 'devDependencies', name: 'sibling', from: 'file:../sibling', to: '^1.2.0' } as const;
const PINNED = 'pinned-dep';

for (const [name, value] of Object.entries({
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
})) {
  process.env[name] = value;
}

function git(cwd: string, args: readonly string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function files(entries: Record<string, string>): FileSet {
  return new Map(Object.entries(entries).map(([path, text]) => [path, Buffer.from(text)]));
}

function packageJson(overrides: { version?: string; pinned?: string; sibling?: string; extra?: string } = {}): string {
  return `${JSON.stringify(
    {
      name: 'template',
      version: overrides.version ?? '0.0.0',
      ...(overrides.extra === undefined ? {} : { description: overrides.extra }),
      dependencies: { [PINNED]: overrides.pinned ?? '1.0.0' },
      devDependencies: { sibling: overrides.sibling ?? LINK.from },
    },
    null,
    2,
  )}\n`;
}

/** The payload as this repository holds it: `file:` links, no lockfile, no destination-only file. */
const OURS = { 'package.json': packageJson(), 'README.md': 'readme 1\n', 'src/a.ts': 'a\n' };

function renderedOf(set: FileSet): Rendered {
  return {
    files: renderFiles(set, { files: new Map(), links: [LINK], pinned: new Set([PINNED]) }),
    links: [LINK],
    pinned: new Set([PINNED]),
  };
}

/** Theirs at the render of OURS, with the files only they have. */
function theirsOf(changes: Record<string, string> = {}): Record<string, string> {
  const rendered = renderedOf(files(OURS)).files;
  return {
    ...Object.fromEntries([...rendered].map(([path, bytes]) => [path, bytes.toString()])),
    'package-lock.json': '{"lockfileVersion": 3}\n',
    '.github/workflows/main.yml': 'on: push\n',
    ...changes,
  };
}

function manifestOf(base: string | null, baseSource: string | null, destinationOnly = ['.github/**']): NpmManifest {
  return {
    packages: {
      [KEY]: {
        distribution: {
          git: {
            repository: 'https://github.com/test-owner/theirs',
            content: { kind: 'rendered' },
            history: { layout: 'main', since: null },
            sync: { mode: 'two-way', base, baseSource },
            destinationOnly,
          },
        },
      },
    },
  } as unknown as NpmManifest;
}

function manifestText(base: string | null, baseSource: string | null): string {
  const quote = (value: string | null): string => (value === null ? 'null' : `"${value}"`);
  return (
    `{\n  "packages": {\n    "${KEY}": {\n      "distribution": {\n        "git": {\n` +
    `          "sync": { "mode": "two-way", "base": ${quote(base)}, "baseSource": ${quote(baseSource)} },\n` +
    `          "destinationOnly": [".github/**"]\n        }\n      }\n    }\n  }\n}\n`
  );
}

type World = {
  readonly scratch: string;
  readonly root: string;
  readonly theirs: string;
  readonly theirsWork: string;
  readonly sources: TwoWaySources;
  readonly readers: { readonly fetchRepository: typeof NETWORK_READERS.fetchRepository };
  readonly printed: string[];
};

function writeTree(directory: string, entries: Record<string, string>): void {
  for (const [path, text] of Object.entries(entries)) {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), text);
  }
}

function world(): World {
  const scratch = mkdtempSync(join(tmpdir(), 'two-way-test-'));
  const root = join(scratch, 'source');
  mkdirSync(root);
  git(root, ['init', '-q', '-b', 'main']);
  writeTree(join(root, 'pkg'), OURS);
  writeFileSync(join(root, 'npm-manifest.json'), manifestText(null, null));
  git(root, ['add', '.']);
  git(root, ['commit', '-q', '-m', 'ours']);
  const theirs = join(scratch, 'theirs.git');
  git(scratch, ['init', '-q', '--bare', '-b', 'main', theirs]);
  const theirsWork = join(scratch, 'theirs-work');
  git(scratch, ['clone', '-q', theirs, theirsWork]);
  git(theirsWork, ['checkout', '-q', '-b', 'main']);
  const sources: TwoWaySources = {
    render: (key, commit) => renderedOf(trackedFiles(root, key, commit)),
    head: () => git(root, ['rev-parse', 'HEAD']),
  };
  return {
    scratch,
    root,
    theirs,
    theirsWork,
    sources,
    readers: { fetchRepository: () => NETWORK_READERS.fetchRepository(theirs) },
    printed: [],
  };
}

/** A commit of theirs holding exactly `entries`, pushed to its main (a local bare repository). */
function theirsCommit(w: World, entries: Record<string, string>, message = 'theirs'): string {
  git(w.theirsWork, ['rm', '-r', '-q', '-f', '--ignore-unmatch', '.']);
  writeTree(w.theirsWork, entries);
  git(w.theirsWork, ['add', '-A']);
  git(w.theirsWork, ['commit', '-q', '--allow-empty', '-m', message]);
  git(w.theirsWork, ['push', '-q', '-f', 'origin', 'HEAD:main']);
  return git(w.theirsWork, ['rev-parse', 'HEAD']);
}

/** This repository with base and baseSource recorded: base = theirs at the render of OURS, baseSource = HEAD. */
function withBase(w: World): { readonly base: string; readonly baseSource: string } {
  const baseSource = git(w.root, ['rev-parse', 'HEAD']);
  const base = theirsCommit(w, theirsOf(), 'base');
  writeFileSync(join(w.root, 'npm-manifest.json'), manifestText(base, baseSource));
  git(w.root, ['commit', '-q', '-am', 'record base']);
  return { base, baseSource };
}

function oursCommit(w: World, entries: Record<string, string>): void {
  writeTree(join(w.root, 'pkg'), entries);
  git(w.root, ['commit', '-q', '-am', 'ours changes']);
}

async function inspect(w: World, manifest: NpmManifest) {
  return inspectGitSync(w.root, manifest, { readers: w.readers, sources: w.sources });
}

function runImport(w: World, manifest: NpmManifest, dryRun = false) {
  return importInto(w.root, manifest, KEY, {
    dryRun,
    readers: w.readers,
    sources: w.sources,
    print: (line) => w.printed.push(line),
  });
}

function stateOf(notes: readonly string[]): string | undefined {
  return notes.map((note) => /^\.\/pkg: ([a-z ]+) \(theirs/.exec(note)?.[1]).find((state) => state !== undefined);
}

test('the states, in the order of DISTD-10', () => {
  const state = (hasBase: boolean, descends: boolean, theirsChanged: boolean, oursChanged: boolean) =>
    syncState({ hasBase, descends, theirsChanged, oursChanged });
  assert.equal(state(false, false, true, true), 'no base');
  assert.equal(state(true, false, false, false), 'rewritten');
  assert.equal(state(true, true, false, false), 'in sync');
  assert.equal(state(true, true, false, true), 'ahead');
  assert.equal(state(true, true, true, false), 'behind');
  assert.equal(state(true, true, true, true), 'diverged');
});

test('compared files leave out the lockfile and the destination-only files (DISTD-07)', () => {
  const compared = comparedFiles(files(theirsOf()), ['.github/**']);
  assert.deepEqual([...compared.keys()].sort(), ['README.md', 'package.json', 'src/a.ts']);
});

test('the render of the import of theirs is theirs (DISTR-12.3), and the import holds the file: link', () => {
  const theirs = files(theirsOf({ 'README.md': 'readme 2\n' }));
  const rendered = renderedOf(files(OURS));
  const imported = importTheirs(theirs, rendered, ['.github/**']);
  assert.equal(JSON.parse(imported.get('package.json')!.toString()).devDependencies.sibling, LINK.from);
  assert.equal(imported.has('package-lock.json'), false);
  assert.equal(imported.has('.github/workflows/main.yml'), false);
  const back = renderFiles(imported, rendered);
  for (const [path, bytes] of comparedFiles(theirs, ['.github/**'])) assert.ok(back.get(path)?.equals(bytes), path);
});

test('owned values: the version, a pinned range and a payload range, each with its owner (DISTD-12)', () => {
  const rendered = renderedOf(files(OURS));
  const before = files(theirsOf());
  const after = files({ 'package.json': packageJson({ version: '9.9.9', pinned: '2.0.0', sibling: '^9.0.0' }) });
  const changes = ownedChanges(before, after, rendered);
  assert.deepEqual(
    changes.map(({ field, from, to }) => [field, from, to]),
    [
      ['version', '0.0.0', '9.9.9'],
      [`dependencies.${PINNED}`, '1.0.0', '2.0.0'],
      ['devDependencies.sibling', LINK.to, '^9.0.0'],
    ],
  );
  assert.match(changes[1]!.owner, /dependencies\.pinned/);
  const unowned = renderedOf(files({ 'package.json': packageJson({ extra: 'theirs only' }) })).files;
  assert.deepEqual(ownedChanges(before, unowned, rendered), []);
});

test('recordBase writes base and baseSource of the entry, the rest unchanged', () => {
  const text = manifestText(null, null);
  const base = 'a'.repeat(40);
  const source = 'b'.repeat(40);
  assert.equal(recordBase(text, KEY, base, source), manifestText(base, source));
  assert.equal(recordBase(manifestText(base, source), KEY, source, base), manifestText(source, base));
});

test('git-sync: no base reports the differences and the owned values, without a finding', async (t) => {
  const w = world();
  t.after(() => rmSync(w.scratch, { recursive: true, force: true }));
  theirsCommit(w, theirsOf({ 'README.md': 'theirs\n', 'package.json': packageJson({ sibling: '^1.0.0' }) }));
  const result = await inspect(w, manifestOf(null, null));
  assert.deepEqual(result.violations, []);
  assert.equal(stateOf(result.notes), 'no base');
  assert.ok(result.notes.some((note) => /2 compared file\(s\) differ: README\.md, package\.json/.test(note)));
  assert.ok(
    result.notes.some((note) => /devDependencies\.sibling: ours renders \^1\.2\.0, theirs has \^1\.0\.0/.test(note)),
  );
});

test('git-sync: in sync, ahead, behind and diverged, with the base invariant holding', async (t) => {
  const w = world();
  t.after(() => rmSync(w.scratch, { recursive: true, force: true }));
  const { base, baseSource } = withBase(w);
  const manifest = manifestOf(base, baseSource);
  let result = await inspect(w, manifest);
  assert.deepEqual(result.violations, []);
  assert.equal(stateOf(result.notes), 'in sync');
  // Only destination-only and generated files change in theirs: still in sync.
  theirsCommit(w, theirsOf({ '.github/workflows/main.yml': 'on: pull_request\n', 'package-lock.json': '{}\n' }));
  assert.equal(stateOf((await inspect(w, manifest)).notes), 'in sync');
  oursCommit(w, { 'src/a.ts': 'a2\n' });
  assert.equal(stateOf((await inspect(w, manifest)).notes), 'ahead');
  theirsCommit(w, theirsOf({ 'README.md': 'theirs\n' }));
  result = await inspect(w, manifest);
  assert.equal(stateOf(result.notes), 'diverged');
  assert.deepEqual(result.violations, []);
  git(w.root, ['checkout', '-q', 'HEAD~1', '--', 'pkg']);
  git(w.root, ['commit', '-q', '-am', 'back']);
  assert.equal(stateOf((await inspect(w, manifest)).notes), 'behind');
});

test('git-sync: theirs rewritten is a finding (DISTR-12.1)', async (t) => {
  const w = world();
  t.after(() => rmSync(w.scratch, { recursive: true, force: true }));
  const { base, baseSource } = withBase(w);
  git(w.theirsWork, ['checkout', '-q', '--orphan', 'other']);
  theirsCommit(w, theirsOf(), 'rewritten');
  const result = await inspect(w, manifestOf(base, baseSource));
  assert.equal(stateOf(result.notes), 'rewritten');
  assert.equal(result.violations.length, 1);
  assert.match(result.violations[0]!.message, /^DISTR-12\.1: theirs .* does not descend from base/);
  assert.equal(result.violations[0]!.subRule, 'DISTR-12.1');
});

test('check --rule DISTR-12 --json: theirs rewritten is a "stop" item, and the rule is broken (DISTR-12.1)', async (t) => {
  const w = world();
  t.after(() => rmSync(w.scratch, { recursive: true, force: true }));
  const { base, baseSource } = withBase(w);
  git(w.theirsWork, ['checkout', '-q', '--orphan', 'other']);
  theirsCommit(w, theirsOf(), 'rewritten');
  writeFileSync(join(w.root, 'npm-manifest.json'), JSON.stringify(manifestOf(base, baseSource), undefined, 2));
  // The CEL rules that check --rule reads in the workspace it checks: those of this repository.
  const repository = join(import.meta.dirname, '..', '..', '..');
  cpSync(join(repository, 'fhevm-npm', 'engine', 'cel'), join(w.root, 'fhevm-npm', 'engine', 'cel'), {
    recursive: true,
  });
  cpSync(join(repository, 'rules'), join(w.root, 'rules'), { recursive: true });
  cpSync(join(repository, 'fhevm-npm', 'rules'), join(w.root, 'fhevm-npm', 'rules'), { recursive: true });
  const outcome = await checkRuleReply({
    workspaceRoot: w.root,
    ruleId: 'DISTR-12',
    gitSync: { readers: w.readers, sources: w.sources },
  });
  assert.ok(!('usageError' in outcome));
  assert.equal(outcome.reply.result, 'broken');
  assert.equal(outcome.exitCode, 1);
  const items = outcome.reply.items.filter((item) => item.subRule === 'DISTR-12.1');
  assert.equal(items.length, 1);
  assert.equal(items[0]!.action, 'stop');
  assert.equal(items[0]!.howtos, undefined);
  assert.match(items[0]!.text, /does not descend from base: a person decides/);
});

test('git-sync: the base invariant broken at baseSource is a finding (DISTR-12.2)', async (t) => {
  const w = world();
  t.after(() => rmSync(w.scratch, { recursive: true, force: true }));
  const baseSource = git(w.root, ['rev-parse', 'HEAD']);
  const base = theirsCommit(w, theirsOf({ 'README.md': 'not the render\n' }));
  const result = await inspect(w, manifestOf(base, baseSource));
  assert.deepEqual(
    result.violations.map((violation) => violation.subRule),
    ['DISTR-12.2'],
  );
  assert.match(result.violations[0]!.message, /differs from base .*: README\.md$/);
});

test('git-sync: a render that loses a change of theirs is a finding (DISTR-12.3)', async (t) => {
  const w = world();
  t.after(() => rmSync(w.scratch, { recursive: true, force: true }));
  const { base, baseSource } = withBase(w);
  // A link whose range theirs wrote differently: the import sets the link back, the render writes ours' range.
  theirsCommit(w, theirsOf({ 'package.json': packageJson({ sibling: '^1.0.0' }) }));
  const result = await inspect(w, manifestOf(base, baseSource));
  assert.deepEqual(
    result.violations.map((violation) => violation.subRule),
    ['DISTR-12.3'],
  );
  assert.ok(result.notes.some((note) => /an import stops: package\.json devDependencies\.sibling/.test(note)));
});

test('git-sync: a render file that matches destinationOnly is a finding; a glob matching nothing is reported (DISTR-12.5)', async (t) => {
  const w = world();
  t.after(() => rmSync(w.scratch, { recursive: true, force: true }));
  const { base, baseSource } = withBase(w);
  const result = await inspect(w, manifestOf(base, baseSource, ['.github/**', 'src/**', 'docs/**']));
  assert.deepEqual(
    result.violations.map((violation) => [violation.subRule, violation.message]),
    [['DISTR-12.5', 'DISTR-12.5: src/a.ts is in the render and matches git.destinationOnly: one file, one owner']],
  );
  assert.ok(result.notes.includes('./pkg: git.destinationOnly docs/** matches nothing in theirs'));
  assert.deepEqual(result.destinationOnlyFiles, ['./pkg: .github/workflows/main.yml', './pkg: src/a.ts']);
});

test('import: behind merges theirs and records base; the result is in sync', async (t) => {
  const w = world();
  t.after(() => rmSync(w.scratch, { recursive: true, force: true }));
  const { base, baseSource } = withBase(w);
  const theirs = theirsCommit(w, theirsOf({ 'README.md': 'theirs\n', 'src/b.ts': 'b\n' }));
  const head = git(w.root, ['rev-parse', 'HEAD']);
  assert.equal(await runImport(w, manifestOf(base, baseSource)), 0, w.printed.join('\n'));
  assert.equal(git(w.root, ['rev-parse', 'HEAD^1']), head);
  const source = git(w.root, ['rev-parse', 'HEAD^2']);
  assert.equal(git(w.root, ['rev-parse', `${source}^`]), baseSource);
  assert.equal(readFileSync(join(w.root, 'pkg/README.md'), 'utf8'), 'theirs\n');
  assert.equal(readFileSync(join(w.root, 'pkg/src/b.ts'), 'utf8'), 'b\n');
  assert.equal(JSON.parse(readFileSync(join(w.root, 'pkg/package.json'), 'utf8')).devDependencies.sibling, LINK.from);
  assert.equal(existsSync(join(w.root, 'pkg/package-lock.json')), false);
  assert.equal(existsSync(join(w.root, 'pkg/.github')), false);
  assert.equal(readFileSync(join(w.root, 'npm-manifest.json'), 'utf8'), manifestText(theirs, source));
  assert.equal(git(w.root, ['status', '--porcelain']), '');
  const after = await inspect(w, manifestOf(theirs, source));
  assert.deepEqual(after.violations, []);
  assert.equal(stateOf(after.notes), 'in sync');
});

test('import: diverged on the same file stops with the merge for a person, base staged', async (t) => {
  const w = world();
  t.after(() => rmSync(w.scratch, { recursive: true, force: true }));
  const { base, baseSource } = withBase(w);
  const theirs = theirsCommit(w, theirsOf({ 'README.md': 'theirs\n' }));
  oursCommit(w, { 'README.md': 'ours\n' });
  assert.equal(await runImport(w, manifestOf(base, baseSource)), 1, w.printed.join('\n'));
  assert.ok(w.printed.some((line) => /the merge has conflicts/.test(line)));
  assert.ok(existsSync(join(w.root, '.git/MERGE_HEAD')));
  assert.match(git(w.root, ['diff', '--cached', '--', 'npm-manifest.json']), new RegExp(theirs));
});

test('import: an owned value changed since base stops it, nothing written (DISTR-12.4)', async (t) => {
  const w = world();
  t.after(() => rmSync(w.scratch, { recursive: true, force: true }));
  const { base, baseSource } = withBase(w);
  const rendered = renderedOf(files(OURS)).files.get('package.json')!.toString();
  theirsCommit(w, theirsOf({ 'package.json': rendered.replace('"1.0.0"', '"2.0.0"'), 'README.md': 'theirs\n' }));
  const head = git(w.root, ['rev-parse', 'HEAD']);
  assert.equal(await runImport(w, manifestOf(base, baseSource)), 1);
  assert.ok(
    w.printed.some((line) => /package\.json dependencies\.pinned-dep: base has 1\.0\.0, theirs has 2\.0\.0/.test(line)),
  );
  assert.equal(git(w.root, ['rev-parse', 'HEAD']), head);
  assert.equal(git(w.root, ['status', '--porcelain']), '');
});

test('import: rewritten theirs stops it (DISTR-12.1)', async (t) => {
  const w = world();
  t.after(() => rmSync(w.scratch, { recursive: true, force: true }));
  const { base, baseSource } = withBase(w);
  git(w.theirsWork, ['checkout', '-q', '--orphan', 'other']);
  theirsCommit(w, theirsOf({ 'README.md': 'theirs\n' }), 'rewritten');
  const head = git(w.root, ['rev-parse', 'HEAD']);
  assert.equal(await runImport(w, manifestOf(base, baseSource)), 1);
  assert.ok(w.printed.some((line) => /does not descend from base/.test(line)));
  assert.equal(git(w.root, ['rev-parse', 'HEAD']), head);
});

test('import: the first one, from no base, keeps the owned values of ours; --dry-run writes nothing', async (t) => {
  const w = world();
  t.after(() => rmSync(w.scratch, { recursive: true, force: true }));
  const theirs = theirsCommit(
    w,
    theirsOf({
      'README.md': 'theirs\n',
      'package.json': packageJson({ sibling: '^1.0.0', pinned: '2.0.0', version: '3.0.0', extra: 'kept' }),
    }),
  );
  const head = git(w.root, ['rev-parse', 'HEAD']);
  assert.equal(await runImport(w, manifestOf(null, null), true), 0);
  assert.ok(w.printed.some((line) => /^DRY RUN, would:/.test(line)));
  assert.ok(w.printed.some((line) => /first import, ours keeps: package\.json devDependencies\.sibling/.test(line)));
  assert.equal(git(w.root, ['rev-parse', 'HEAD']), head);
  assert.equal(git(w.root, ['status', '--porcelain']), '');
  assert.equal(await runImport(w, manifestOf(null, null)), 0, w.printed.join('\n'));
  const json = JSON.parse(readFileSync(join(w.root, 'pkg/package.json'), 'utf8'));
  assert.equal(json.devDependencies.sibling, LINK.from);
  assert.equal(json.description, 'kept');
  assert.equal(json.dependencies[PINNED], '1.0.0');
  assert.equal(json.version, '0.0.0');
  assert.equal(readFileSync(join(w.root, 'pkg/README.md'), 'utf8'), 'theirs\n');
  assert.equal(
    readFileSync(join(w.root, 'npm-manifest.json'), 'utf8'),
    manifestText(theirs, git(w.root, ['rev-parse', 'HEAD^2'])),
  );
});
