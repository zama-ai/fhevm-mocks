// Run, from the root of the repository: node --test 'guardrails/typescript-lint/test/*.test.mjs'
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { changedLines, isOnChangedLine } from '../lint-style.mjs';

describe('the changed lines of a diff', () => {
  it('reads added and changed ranges, and ignores deletions', () => {
    const diff =
      '--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n@@ -5,0 +6,3 @@\n@@ -20,2 +23,0 @@\n--- a/y.ts\n+++ /dev/null\n@@ -1 +0,0 @@';
    assert.deepEqual(
      [...changedLines(diff)],
      [
        [
          'x.ts',
          [
            [1, 1],
            [6, 8],
          ],
        ],
      ],
    );
    assert.ok(isOnChangedLine({ line: 7 }, [[6, 8]]));
    assert.ok(!isOnChangedLine({ line: 9 }, [[6, 8]]));
  });
});

describe('the script', () => {
  const script = fileURLToPath(new URL('../lint-style.mjs', import.meta.url));
  const plugin = new URL('../index.mjs', import.meta.url).href;
  const parser = import.meta.resolve('typescript-eslint');
  let root;
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  const commit = () =>
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'x', '--no-gpg-sign');
  const write = (name, text) => writeFileSync(join(root, name), text);
  const run = (...args) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8' });
    return { status, text: stdout + stderr };
  };
  const config = (rules, more = '') => `import rules from '${plugin}';
import tseslint from '${parser}';
export default [
  { files: ['**/*.ts'], languageOptions: { parser: tseslint.parser }, plugins: { my: rules }, rules: ${rules} },
  ${more}
];`;

  before(() => {
    root = mkdtempSync(join(tmpdir(), 'lint-style-'));
    write(
      'eslint.config.mjs',
      config(
        "{ 'my/object-argument': 'error', 'my/typed-variables': 'error', 'my/import-block': 'off' }",
        // The last block has no rule of the others.
        "{ files: ['b.ts'], rules: { 'my/no-null-type': 'error' } },",
      ),
    );
    write('a.ts', 'let a;\nconst ok = 1;\n');
    git('init', '-q');
    git('add', '.');
    commit();
    write('a.ts', 'let a;\nconst ok = 2;\nlet c;\n');
    write('é.ts', 'let d;\n');
    write('notes.md', 'let e;\n');
  });
  after(() => rmSync(root, { recursive: true, force: true }));

  it('reads every line of a file', () => {
    const { status, text } = run('a.ts');
    assert.equal(status, 1);
    assert.match(text, /^a\.ts:1:5 /m);
    assert.match(text, /^a\.ts:3:5 /m);
  });
  it('reads only the changed lines, and the new files that the configuration covers', () => {
    const { status, text } = run('--changed');
    assert.equal(status, 1);
    assert.doesNotMatch(text, /a\.ts:1:/);
    assert.match(text, /^a\.ts:3:5 /m);
    assert.match(text, /^é\.ts:1:5 /m);
    assert.match(text, /❌ 2 style problem/);
  });
  it('knows the rules of every block, with or without the prefix', () => {
    for (const rule of ['typed-variables', 'my/typed-variables'])
      assert.match(run('a.ts', '--rule', rule).text, /❌ 2 style problem/);
    for (const rule of ['object-argument', 'no-null-type']) assert.equal(run('a.ts', '--rule', rule).status, 0);
  });
  it('refuses a rule that is unknown or off', () => {
    for (const rule of ['typo', 'import-block']) {
      const { status, text } = run('a.ts', '--rule', rule);
      assert.equal(status, 2);
      assert.match(text, /Unknown rule/);
    }
  });
  it('takes another configuration', () => {
    write('other.mjs', config("{ 'my/no-null-type': 'error' }"));
    assert.equal(run('a.ts', '--config', 'other.mjs').status, 0);
    assert.equal(run('a.ts', '--config', 'missing.mjs').status, 2);
    rmSync(join(root, 'other.mjs'));
  });
  it('fixes only what it is asked to', () => {
    write('other.mjs', config("{ 'my/import-block': 'error', 'my/field-per-line': 'error' }"));
    write('fix.ts', "import 'a';\n\nimport 'b';\nexport const c = { d, e };\n");
    assert.equal(run('fix.ts', '--config', 'other.mjs', '--fix', '--rule', 'import-block').status, 0);
    assert.equal(readFileSync(join(root, 'fix.ts'), 'utf8'), "import 'a';\nimport 'b';\nexport const c = { d, e };\n");
    for (const name of ['other.mjs', 'fix.ts']) rmSync(join(root, name));
  });
  it('fixes the changed lines, then reports what is left on them', () => {
    write('other.mjs', config("{ 'my/function-doc-lines': 'error', 'my/typed-variables': 'error' }"));
    write('fix.ts', '/** Old. */\nfunction f() {}\nlet old;\n');
    git('add', 'fix.ts');
    commit();
    write('fix.ts', '/** New. */\nfunction f() {}\nlet fresh;\n');
    const { status, text } = run('fix.ts', '--changed', '--config', 'other.mjs', '--fix');
    assert.equal(status, 1);
    assert.match(text, /^fix\.ts:5:5 /m);
    assert.match(readFileSync(join(root, 'fix.ts'), 'utf8'), /^\/\*\*\n \* New\./);
    git('rm', '-qf', 'fix.ts');
    commit();
    rmSync(join(root, 'other.mjs'));
  });
  it('reads every changed file, whatever its name and the settings of git', () => {
    const names = ['a b.ts', 'dir c/d é.ts', 'plain.ts'];
    mkdirSync(join(root, 'dir c'));
    for (const name of names) write(name, 'f();\n');
    git('add', '.');
    commit();
    for (const name of names) write(name, 'f();\nlet x;\n');
    for (const noprefix of ['false', 'true']) {
      git('config', 'diff.noprefix', noprefix);
      const { text } = run('--changed', ...names);
      for (const name of names) assert.ok(text.includes(`${name}:2:5 `), `${noprefix}, ${name}: ${text}`);
    }
    git('config', '--unset', 'diff.noprefix');
    assert.doesNotMatch(run('--changed', 'dir c').text, /plain/);
  });
  it('stops when it cannot read the name of a changed file', { skip: process.platform === 'win32' }, () => {
    write('q"q.ts', 'f();\n');
    git('add', '.');
    commit();
    write('q"q.ts', 'let x;\n');
    const { status, text } = run('--changed');
    assert.equal(status, 2);
    assert.match(text, /Cannot read the name/);
    git('rm', '-qf', 'q"q.ts');
    commit();
  });
  it('reports a file that does not parse, whatever the rule', () => {
    write('bad.ts', 'let = ;\n');
    assert.match(run('bad.ts', '--rule', 'no-null-type').text, /parse-error/);
    rmSync(join(root, 'bad.ts'));
  });
  it('does not fail on a warning, and can give only the numbers', () => {
    write('other.mjs', config("{ 'my/typed-variables': 'warn' }"));
    const { status, text } = run('a.ts', '--config', 'other.mjs', '--summary');
    assert.equal(status, 0);
    assert.match(text, /2 {2}typed-variables\n✅ no style problem, 2 warning/);
    rmSync(join(root, 'other.mjs'));
  });
  it('works without a commit, and without git for a file that is named', () => {
    const folder = mkdtempSync(join(tmpdir(), 'lint-style-new-'));
    const here = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: folder, encoding: 'utf8' });
    writeFileSync(join(folder, 'eslint.config.mjs'), config("{ 'my/typed-variables': 'error' }"));
    writeFileSync(join(folder, 'a.ts'), 'let a;\n');
    assert.match(here('a.ts').stdout, /^a\.ts:1:5 /);
    assert.equal(here('--changed').status, 2);
    execFileSync('git', ['init', '-q'], { cwd: folder });
    assert.match(here('--changed').stdout, /^a\.ts:1:5 /);
    execFileSync('git', ['add', '.'], { cwd: folder });
    assert.match(here('--changed').stdout, /^a\.ts:1:5 /);
    rmSync(folder, { recursive: true });
  });
  it('says how to call it', () => {
    assert.equal(run('srcc/typo.ts').status, 2);
    assert.equal(run().status, 2);
    assert.equal(run('--typo').status, 2);
  });
});
