import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { REVIEWED_FILE, validateRepositoryRootUse } from '../base/checks/repository-root-use.ts';

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..');

type Tree = Readonly<Record<string, string>>;

const BELOW_ROOT_TEST = "test('below the repository root: the check still holds', () => {});\n";

const GATE = [
  'check-npm-cli-pre-build: # Internal',
  '\t$(call run-fhevm-npm,check fhetest-consistency)',
  '\t$(call run-fhevm-npm,check manifest-coverage)',
  '\t$(call run-fhevm-npm,check names)',
  '',
].join('\n');

/** A tree that holds TOPOR-06: no use of a repository root, one below-root test, the gate in order. */
const HOLDING: Tree = {
  'fhevm-npm/base/clean.ts': 'export const workspace = 1;\n',
  'fhevm-npm/test/a.test.ts': BELOW_ROOT_TEST,
  Makefile: GATE,
};

/** The lines each sub-rule reports on `tree`, as `<sub-rule> <file>: <message>`. */
function check(tree: Tree, reviewed: readonly string[] = []): readonly string[] {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-repository-root-use-'));
  try {
    for (const [file, text] of Object.entries(tree)) {
      mkdirSync(dirname(join(workspace, file)), { recursive: true });
      writeFileSync(join(workspace, file), text);
    }
    return validateRepositoryRootUse({ workspaceRoot: workspace, reviewed }).map(
      (violation) => `${violation.subRule} ${violation.packageKey}: ${violation.message}`,
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

test('TOPOR-06: a tree with no repository root, a below-root test and the gate in order holds', () => {
  assert.deepEqual(check(HOLDING), []);
});

test('TOPOR-06.1: a use of a repository root that the reviewed list does not hold is reported, with its line', () => {
  const tree: Tree = {
    ...HOLDING,
    'fhevm-npm/base/uses.ts': [
      "const repoRoot = git(['rev-parse', '--show-toplevel']);",
      '    readStatus(repoRoot);',
      "git(['ls-files', '--', pathspec]);",
      'const unrelated = 1;',
      '',
    ].join('\n'),
    'fhevm-npm/base/other.ts': "git(['ls-files', '--', pathspec]);\n",
    'fhevm-npm/test/skipped.ts': 'const repoRoot = 1;\n',
    'fhevm-npm/node_modules/x/index.ts': 'const repoRoot = 1;\n',
  };

  assert.deepEqual(check(tree, ['fhevm-npm/base/uses.ts:readStatus(repoRoot);']), [
    "TOPOR-06.1 fhevm-npm/base/uses.ts: not in rules/topology/checks/TOPOR-06.reviewed.txt, the line to add once reviewed: fhevm-npm/base/uses.ts:const repoRoot = git(['rev-parse', '--show-toplevel']);",
    "TOPOR-06.1 fhevm-npm/base/uses.ts: not in rules/topology/checks/TOPOR-06.reviewed.txt, the line to add once reviewed: fhevm-npm/base/uses.ts:git(['ls-files', '--', pathspec]);",
  ]);
});

test('TOPOR-06.1: every name of a repository root counts, a longer word does not', () => {
  const names = ['show-prefix', 'gitRepositoryRoot', 'resolveRepoRoot', 'gitRepoRoot', 'repositoryRoot'];
  const tree: Tree = {
    ...HOLDING,
    'fhevm-npm/base/names.ts': [...names.map((name) => `use(${name});`), 'use(myRepoRootish);', ''].join('\n'),
  };

  assert.equal(check(tree).length, names.length);
});

test('TOPOR-06.2: no test named below the repository root, or only a skipped one, is reported', () => {
  assert.deepEqual(check({ ...HOLDING, 'fhevm-npm/test/a.test.ts': "test('another name', () => {});\n" }), [
    "TOPOR-06.2 fhevm-npm/test: no test named '… below the repository root …'",
  ]);
  assert.deepEqual(
    check({ ...HOLDING, 'fhevm-npm/test/a.test.ts': "test.skip('below the repository root: x', () => {});\n" }),
    ["TOPOR-06.2 fhevm-npm/test: no test named '… below the repository root …'"],
  );
  assert.deepEqual(
    check({ ...HOLDING, 'fhevm-npm/test/a.test.ts': 'void test(`below the repository root: x`, () => {});\n' }),
    [],
  );
});

test('TOPOR-06.3: a check before check manifest-coverage, or a line that does not stop the gate, is reported', () => {
  const gate = [
    'check-npm-cli-pre-build: # Internal',
    '\t$(call run-fhevm-npm,check fhetest-consistency)',
    '\t$(call run-fhevm-npm,check names)',
    '\t@# $(call run-fhevm-npm,check commented)',
    '\t$(call run-fhevm-npm,check manifest-coverage)',
    '\t-$(call run-fhevm-npm,check foundry)',
    '\t$(call run-fhevm-npm,check scripts) || true',
    '',
    'other:',
    '\t$(call run-fhevm-npm,check outside)',
  ].join('\n');

  assert.deepEqual(check({ ...HOLDING, Makefile: gate }), [
    'TOPOR-06.3 Makefile: runs before check manifest-coverage: check names',
    'TOPOR-06.3 Makefile: does not stop the gate: \t-$(call run-fhevm-npm,check foundry)',
    'TOPOR-06.3 Makefile: does not stop the gate: \t$(call run-fhevm-npm,check scripts) || true',
  ]);
});

test('TOPOR-06.3: a gate without check manifest-coverage is reported, and every check it runs', () => {
  const gate = ['check-npm-cli-pre-build:', '\t$(call run-fhevm-npm,check names)', ''].join('\n');

  assert.deepEqual(check({ ...HOLDING, Makefile: gate }), [
    'TOPOR-06.3 Makefile: no check manifest-coverage',
    'TOPOR-06.3 Makefile: runs before check manifest-coverage: check names',
  ]);
});

test('TOPOR-06: a tree without the Makefile is not decided: it throws, never passes', () => {
  const { Makefile: _, ...withoutMakefile } = HOLDING;

  assert.throws(() => check(withoutMakefile), /Makefile/);
});

test('TOPOR-06 holds on the real tree, with the reviewed list of the repository', () => {
  const reviewed = readFileSync(join(SOURCE_WORKSPACE, REVIEWED_FILE), 'utf8').split('\n').filter(Boolean);

  assert.deepEqual(validateRepositoryRootUse({ workspaceRoot: SOURCE_WORKSPACE, reviewed }), []);
});
