// Run: node --test 'guardrails/comment-lint/test/*.test.mjs'
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { files, kindOf } from '../files.mjs';

const folders = [];
after(() => {
  for (const folder of folders) rmSync(folder, { recursive: true });
});

/** A git repository with these files. */
function repository(contents) {
  const root = mkdtempSync(join(tmpdir(), 'comment-scripts-'));
  folders.push(root);
  execFileSync('git', ['init', '-q'], { cwd: root });
  for (const [path, text] of Object.entries(contents)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

function run(script, root, ...args) {
  const path = fileURLToPath(new URL(`../${script}`, import.meta.url));
  const { status, stdout, stderr } = spawnSync(process.execPath, [path, ...args], { cwd: root, encoding: 'utf8' });
  return { status, stdout, stderr };
}

describe('the kinds of files', () => {
  it('are known by their extension or their name', () => {
    for (const [path, kind] of [
      ['a/b.ts', 'typescript'],
      ['a.test.mts', 'typescript'],
      ['a.cjs', 'javascript'],
      ['A.sol', 'solidity'],
      ['A.sol.template', 'solidity'],
      ['a.ts.template', undefined],
      ['.github/a.yml', 'hash'],
      ['a/Makefile', 'hash'],
      ['GNUmakefile', 'hash'],
      ['a.json', undefined],
      ['LICENSE', undefined],
    ])
      assert.equal(kindOf(path), kind, path);
  });
  it('are the same in the configuration', () => {
    for (const [kind, patterns] of Object.entries(files))
      for (const pattern of patterns) assert.equal(kindOf(pattern.replace('**/', '').replace('*', 'a')), kind, pattern);
  });
});

describe('list-comments', () => {
  it('lists each group once, and names what it does not read', () => {
    const root = repository({
      'a.ts': "// One,\n// two.\nconst a = '// no';\n/** Doc. */\nexport const b: number = 1; // after\n",
      'b.yml': '# Why.\na: 1 # not listed\n',
      'c.json': '{}',
      'd.json': '{}',
    });
    symlinkSync('a.ts', join(root, 'link.ts'));
    const { status, stdout } = run('list-comments.mjs', root);
    assert.equal(status, 0);
    assert.deepEqual(
      stdout
        .trim()
        .split('\n')
        .slice(0, 4)
        .map((line) => line.split('  ')[0]),
      ['a.ts:1', 'a.ts:4', 'a.ts:5', 'b.yml:1'],
    );
    assert.match(stdout, /4 comment\(s\)\nNot read: \.json \(2\)/);
  });
  it('shows the first words, without the marks of the comment', () => {
    const root = repository({
      'a.ts': '/**\n * Doc.\n */\nf();\n/** Short. */\nf();\n// **Bold** `x`, in pkg/*/\nf();\n/* a */ f();\n',
      'B.sol': '/// Slash.\ncontract B {}\n',
    });
    const words = run('list-comments.mjs', root)
      .stdout.split('\n')
      .slice(0, 5)
      .map((line) => line.replace(/^\S+ {2}/, ''));
    assert.deepEqual(words, ['Slash.', 'Doc.', 'Short.', '**Bold** `x`, in pkg/*/', 'a']);
  });
  it('shows the whole comment and the code after it with --context', () => {
    const root = repository({
      'a.ts':
        'if (a) {\n  // One,\n  // two.\n\n  /* Other. */\n  f();\n  g();\n}\nh(); // after\n/**\n * Doc.\n */\nk();\n',
    });
    const { status, stdout } = run('list-comments.mjs', root, '--context', '1');
    assert.equal(status, 0);
    assert.equal(
      stdout,
      [
        'a.ts:2\n  // One,\n  // two.\n  | f();\n',
        'a.ts:5\n  /* Other. */\n  | f();\n',
        'a.ts:9\n  | h(); // after\n',
        'a.ts:10\n  /**\n   * Doc.\n   */\n  | k();\n',
        '4 comment(s)\n',
      ].join('\n'),
    );
    assert.match(run('list-comments.mjs', root, '--context', '2', 'a.ts').stdout, /\| f\(\);\n {2}\| g\(\);/);
    for (const wrong of ['0', 'x', '1.5']) assert.equal(run('list-comments.mjs', root, '--context', wrong).status, 2);
    assert.equal(run('list-comments.mjs', root, '--nope').status, 2);
  });
  it('fails on a file that it cannot read', () => {
    const { status, stderr } = run('list-comments.mjs', repository({ 'a.ts': 'const = ;' }));
    assert.equal(status, 1);
    assert.match(stderr, /a\.ts: not read/);
  });
});

describe('list-until-tool', () => {
  it('lists the markers by kind, in every kind of file', () => {
    const root = repository({
      'a.ts': '// Why.\n// @until-tool test: run both\nf();\n',
      'A.sol': '// Why.\n// @until-tool check: read the slot\ncontract A {}\n',
      'b.yml': '# Why.\n# @until-tool check: compare\na: 1\n',
      'c.ts': "// Write `@until-tool` there.\nconst a = '// @until-tool';\n",
      'd.md': '// @until-tool nothing\n',
    });
    const { status, stdout } = run('list-until-tool.mjs', root);
    assert.equal(status, 0);
    assert.match(
      stdout,
      /check \(2\)\n {2}A\.sol:2 {2}read the slot\n {2}b\.yml:2 {2}compare\ntest \(1\)\n {2}a\.ts:2 {2}run both/,
    );
    assert.match(stdout, /3 comment\(s\) wait for a tool, 0 error/);
    assert.match(run('list-until-tool.mjs', root, 'a.ts').stdout, /1 comment\(s\)/);
  });
  it('fails on a wrong marker, and on one that the lint does not read', () => {
    const root = repository({
      'a.ts': '// Why.\n// @until-tool magic: x\nf();\n',
      'b.sql': '-- @until-tool check: x\n',
    });
    const { status, stderr } = run('list-until-tool.mjs', root);
    assert.equal(status, 1);
    assert.match(stderr, /a\.ts:2: write/);
    assert.match(stderr, /b\.sql:1: the lint does not read/);
  });
  it('takes another name of the tag', () => {
    const root = repository({ 'a.ts': '// Why.\n// @todo-tool test: x\nf();\n' });
    assert.match(run('list-until-tool.mjs', root).stdout, /^0 comment/);
    assert.match(run('list-until-tool.mjs', root, '--tag', '@todo-tool').stdout, /1 comment/);
    assert.equal(run('list-until-tool.mjs', root, '--tag', 'todo').status, 2);
    assert.equal(run('list-until-tool.mjs', root, '--nope').status, 2);
  });
});
