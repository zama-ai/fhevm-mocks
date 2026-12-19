import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

// check-howto-fixes.mjs: each sub-rule that a live how-to lists in `fixes` exists, in a live rule, once, in order.

const REPOSITORY = join(import.meta.dirname, '..', '..', '..');
const SCRIPT = join(REPOSITORY, '.claude', 'skills', 'reg', 'check-howto-fixes.mjs');

type Run = { readonly status: number | null; readonly stdout: string; readonly stderr: string };

function run(root: string): Run {
  const result = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const RULE =
  '---\nid: AR-01\ntag: HOLD\n---\n\n## Rule\n\n**AR-01.1** One.\n\n**AR-01.2** Two.\n\n## Check\n\n**AR-01.3** Not a sub-rule.\n';
const RETIRED_RULE = '---\nid: AR-02\ntag: RETIRED\n---\n\n> No longer used.\n';

function howto(id: string, fixes: readonly string[], tag = 'DRAFT'): string {
  const list = fixes.map((fix) => `\n  - ${fix}`).join('');
  return `---\nid: ${id}\ntag: ${tag}\ntitle: T ${id}\nshort: S.\n${fixes.length === 0 ? '' : `fixes:${list}\n`}---\n\n1. Step.\n`;
}

/** A rules root with the book `a`: a rule with two sub-rules, a retired rule, and the given how-tos. */
function books(howtos: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-howto-fixes-'));
  const files: Record<string, string> = {
    'a/rules/entries/AR-01.md': RULE,
    'a/rules/entries/AR-02.md': RETIRED_RULE,
    ...Object.fromEntries(Object.entries(howtos).map(([id, text]) => [`a/howtos/entries/${id}.md`, text])),
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

function withBooks(howtos: Readonly<Record<string, string>>, check: (result: Run) => void): void {
  const root = books(howtos);
  try {
    check(run(root));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('live sub-rules, sorted, give no finding; a how-to with no fixes is fine', () => {
  withBooks({ 'AH-01': howto('AH-01', ['AR-01.1', 'AR-01.2']), 'AH-02': howto('AH-02', []) }, (result) => {
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(result.stdout, '');
  });
});

test('each broken fixes entry is one finding, and the exit code is 1', () => {
  const cases: readonly (readonly [string, RegExp])[] = [
    ['AR-01.9', /AH-01: fixes AR-01\.9, which AR-01 does not have/],
    ['AR-01.3', /AH-01: fixes AR-01\.3, which AR-01 does not have/],
    ['AR-01', /AH-01: fixes AR-01, which is no sub-rule ID/],
    ['AR-02.1', /AH-01: fixes AR-02\.1, whose rule AR-02 is retired/],
    ['AR-07.1', /AH-01: fixes AR-07\.1, whose rule AR-07 does not exist/],
  ];
  for (const [fix, message] of cases) {
    withBooks({ 'AH-01': howto('AH-01', [fix]) }, (result) => {
      assert.equal(result.status, 1, fix);
      assert.match(result.stdout, message, fix);
      assert.equal(result.stdout.trim().split('\n').length, 1, result.stdout);
    });
  }
});

test('a repeated or unsorted fixes list is a finding', () => {
  withBooks({ 'AH-01': howto('AH-01', ['AR-01.1', 'AR-01.1']) }, (result) => {
    assert.equal(result.status, 1);
    assert.match(result.stdout, /AH-01: fixes AR-01\.1 twice/);
  });
  withBooks({ 'AH-01': howto('AH-01', ['AR-01.2', 'AR-01.1']) }, (result) => {
    assert.equal(result.status, 1);
    assert.match(result.stdout, /AH-01: fixes is not sorted: AR-01\.1, AR-01\.2/);
  });
});

test('a retired how-to is not checked', () => {
  withBooks({ 'AH-01': howto('AH-01', ['AR-01.9'], 'RETIRED') }, (result) => {
    assert.equal(result.status, 0, result.stdout);
  });
});

test('a root with no how-to registry is not decided, exit 2', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-howto-fixes-'));
  try {
    const result = run(root);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /no how-to registry/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the how-tos of this repository fix live sub-rules only', () => {
  const result = run(join(REPOSITORY, 'rules'));
  assert.equal(result.status, 0, result.stdout + result.stderr);
});
