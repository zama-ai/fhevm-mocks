import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';

import { type SpaceFetcher, checkGitbookSync } from '../commands/check-gitbook-sync.ts';
import { parseNpmManifest } from '../manifest.ts';

// A generator with the interface of NR-115 (`--summary <space>/SUMMARY.md --docs <folder>`): it copies page.md
// of the docs folder to <space>/demo/page.md, and fails when the docs folder holds a file named FAIL.
const GENERATOR = `
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
const { values } = parseArgs({ options: { summary: { type: 'string' }, docs: { type: 'string' } } });
if (existsSync(join(values.docs, 'FAIL'))) { console.error('the docs folder is broken'); process.exit(1); }
const space = dirname(values.summary);
mkdirSync(join(space, 'demo'), { recursive: true });
copyFileSync(join(values.docs, 'page.md'), join(space, 'demo/page.md'));
`;

const scratches: string[] = [];
afterEach(() => {
  for (const folder of scratches.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** A workspace with one product, and a target space that holds `saved`, a map from a path of the space to its text. */
function setup(saved: Readonly<Record<string, string>>, page = '# Page\n') {
  const root = mkdtempSync(join(tmpdir(), 'gitbook-sync-test-'));
  scratches.push(root);
  mkdirSync(join(root, 'product/docs'), { recursive: true });
  writeFileSync(join(root, 'product/docs/export-map.json'), JSON.stringify({ target: 'docs/space', root: 'demo' }));
  writeFileSync(join(root, 'product/docs/page.md'), page);
  writeFileSync(join(root, 'generate.mjs'), GENERATOR);
  const remote = join(root, 'remote');
  for (const [path, text] of Object.entries(saved)) {
    mkdirSync(join(remote, 'docs/space', path, '..'), { recursive: true });
    writeFileSync(join(remote, 'docs/space', path), text);
  }
  const fetchSpace: SpaceFetcher = (_repository, _branch, paths, destination) => {
    for (const path of paths) cpSync(join(remote, path), join(destination, path), { recursive: true });
    return '0123456789abcdef0123456789abcdef01234567';
  };
  const manifest = parseNpmManifest({
    packageJson: { published: { required: [], excluded: [] } },
    packages: { '.': { kind: 'workspace-root', type: 'esm', browser: false, name: 'w', private: true, member: false } },
    docs: {
      target: { repository: 'https://github.com/example/docs', branch: 'release/0.14.x' },
      products: { './product/docs': { generator: './generate.mjs' } },
    },
  });
  return { root, manifest, fetchSpace };
}

/** The differences that a report notes, without the closing count; a difference never fails (NR-115, GAP). */
function differences(report: ReturnType<typeof checkGitbookSync>): readonly string[] {
  assert.deepEqual(report.violations, [], 'a difference is reported, never a violation');
  const notes = report.notes ?? [];
  if (notes.length > 0) assert.match(notes.at(-1) as string, /^\d+ difference\(s\), reported only/);
  return notes.slice(0, -1);
}

const messages = (report: ReturnType<typeof checkGitbookSync>) =>
  report.violations.map((v) => `${v.rule} ${v.message}`);

test('passes when the generated space equals the saved one', () => {
  const { root, manifest, fetchSpace } = setup({ 'SUMMARY.md': '## Demo\n', 'demo/page.md': '# Page\n' });
  const report = checkGitbookSync({ workspaceRoot: root, manifest, fetchSpace });
  assert.deepEqual(messages(report), []);
  assert.equal(report.notes, undefined);
});

test('reports a page edited on the target, with the first differing line, without failing', () => {
  const { root, manifest, fetchSpace } = setup({ 'SUMMARY.md': '## Demo\n', 'demo/page.md': '# Page, edited\n' });
  const [message, ...rest] = differences(checkGitbookSync({ workspaceRoot: root, manifest, fetchSpace }));
  assert.equal(rest.length, 0);
  assert.match(
    message as string,
    /^\[NR-115\] \.\/product\/docs: docs\/space\/demo\/page\.md: differs from release\/0\.14\.x \(0123456789ab\)/,
  );
  assert.match(message as string, /line 1: fhevm has "# Page, edited", fhevm-mocks generates "# Page"/);
});

test('reports a difference of line endings alone', () => {
  const { root, manifest, fetchSpace } = setup({ 'SUMMARY.md': '## Demo\n', 'demo/page.md': '# Page\r\n' });
  assert.equal(differences(checkGitbookSync({ workspaceRoot: root, manifest, fetchSpace })).length, 1);
});

test('reports a file that only the target has', () => {
  const { root, manifest, fetchSpace } = setup({
    'SUMMARY.md': '## Demo\n',
    'demo/page.md': '# Page\n',
    'demo/added-on-gitbook.md': '# Added\n',
  });
  assert.deepEqual(differences(checkGitbookSync({ workspaceRoot: root, manifest, fetchSpace })), [
    '[NR-115] ./product/docs: docs/space/demo/added-on-gitbook.md: on release/0.14.x (0123456789ab) of https://github.com/example/docs, but not generated',
  ]);
});

test('reports a page that the target does not have yet', () => {
  const { root, manifest, fetchSpace } = setup({ 'SUMMARY.md': '## Demo\n' });
  assert.deepEqual(differences(checkGitbookSync({ workspaceRoot: root, manifest, fetchSpace })), [
    '[NR-115] ./product/docs: docs/space/demo/page.md: generated, but missing on release/0.14.x (0123456789ab) of https://github.com/example/docs',
  ]);
});

test('fails when the generator fails, with its error', () => {
  const { root, manifest, fetchSpace } = setup({ 'SUMMARY.md': '## Demo\n', 'demo/page.md': '# Page\n' });
  writeFileSync(join(root, 'product/docs/FAIL'), '');
  assert.deepEqual(messages(checkGitbookSync({ workspaceRoot: root, manifest, fetchSpace })), [
    'NR-115 ./generate.mjs failed: the docs folder is broken',
  ]);
});

test('fails when the target space has no SUMMARY.md', () => {
  const { root, manifest, fetchSpace } = setup({ 'demo/page.md': '# Page\n' });
  assert.match(
    messages(checkGitbookSync({ workspaceRoot: root, manifest, fetchSpace }))[0] as string,
    /has no docs\/space\/SUMMARY\.md$/,
  );
});

test('fails when the manifest names no docs entry', () => {
  const { root, fetchSpace } = setup({});
  const manifest = parseNpmManifest({
    packageJson: { published: { required: [], excluded: [] } },
    packages: { '.': { kind: 'workspace-root', type: 'esm', browser: false, name: 'w', private: true, member: false } },
  });
  assert.deepEqual(messages(checkGitbookSync({ workspaceRoot: root, manifest, fetchSpace })), [
    'NR-115 names no `docs` entry: no doc to check',
  ]);
});

test('the manifest refuses a docs entry with no product or a generator that is not a .mjs path', () => {
  const withDocs = (docs: unknown) => () =>
    parseNpmManifest({
      packageJson: { published: { required: [], excluded: [] } },
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, name: 'w', private: true, member: false },
      },
      docs,
    });
  const target = { repository: 'https://github.com/example/docs', branch: 'release/0.14.x' };
  assert.throws(withDocs({ target, products: {} }), /must name at least one product/);
  assert.throws(withDocs({ target, products: { './docs': { generator: '../outside.mjs' } } }), /\.mjs script/);
  assert.throws(
    withDocs({ target, products: { './docs': { generator: './g.mjs', args: ['--x'] } } }),
    /Unrecognized key/,
  );
});
