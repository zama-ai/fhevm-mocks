import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { validateRepositoryRootUse } from '../base/checks/repository-root-use.ts';

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..', '..');

type Tree = Readonly<Record<string, string>>;

const BELOW_ROOT_TEST = "test('below the repository root: the check still holds', () => {});\n";

const GATE = [
  'check-npm-cli-pre-build: # Internal',
  '\t$(call run-fhevm-npm,check fhetest-consistency)',
  '\t$(call run-fhevm-npm,check manifest-coverage)',
  '\t$(call run-fhevm-npm,check names)',
  '',
].join('\n');

/** A tree that holds TOPOR-06: one below-root test, the gate in order. */
const HOLDING: Tree = {
  'fhevm-npm/engine/base/clean.ts': 'export const workspace = 1;\n',
  'fhevm-npm/engine/test/a.test.ts': BELOW_ROOT_TEST,
  Makefile: GATE,
};

/** The lines each sub-rule reports on `tree`, as `<sub-rule> <file>: <message>`. */
function check(tree: Tree): readonly string[] {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-repository-root-use-'));
  try {
    for (const [file, text] of Object.entries(tree)) {
      mkdirSync(dirname(join(workspace, file)), { recursive: true });
      writeFileSync(join(workspace, file), text);
    }
    return validateRepositoryRootUse({ workspaceRoot: workspace }).map(
      (violation) => `${violation.subRule} ${violation.packageKey}: ${violation.message}`,
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

test('TOPOR-06: a tree with a below-root test and the gate in order holds', () => {
  assert.deepEqual(check(HOLDING), []);
});

test('TOPOR-06: a use of a repository root is not a finding: no reviewed list, no scan of the code', () => {
  const tree: Tree = {
    ...HOLDING,
    'fhevm-npm/engine/base/uses.ts': [
      "const repoRoot = git(['rev-parse', '--show-toplevel']);",
      "git(['ls-files', '--', pathspec]);",
      '',
    ].join('\n'),
  };

  assert.deepEqual(check(tree), []);
});

test('TOPOR-06.1: no test named below the repository root, or only a skipped one, is reported', () => {
  assert.deepEqual(check({ ...HOLDING, 'fhevm-npm/engine/test/a.test.ts': "test('another name', () => {});\n" }), [
    "TOPOR-06.1 fhevm-npm/engine/test: no test named '… below the repository root …'",
  ]);
  assert.deepEqual(
    check({ ...HOLDING, 'fhevm-npm/engine/test/a.test.ts': "test.skip('below the repository root: x', () => {});\n" }),
    ["TOPOR-06.1 fhevm-npm/engine/test: no test named '… below the repository root …'"],
  );
  assert.deepEqual(
    check({ ...HOLDING, 'fhevm-npm/engine/test/a.test.ts': 'void test(`below the repository root: x`, () => {});\n' }),
    [],
  );
});

test('TOPOR-06.2: a check before check manifest-coverage, or a line that does not stop the gate, is reported', () => {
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
    'TOPOR-06.2 Makefile: runs before check manifest-coverage: check names',
    'TOPOR-06.2 Makefile: does not stop the gate: \t-$(call run-fhevm-npm,check foundry)',
    'TOPOR-06.2 Makefile: does not stop the gate: \t$(call run-fhevm-npm,check scripts) || true',
  ]);
});

test('TOPOR-06.2: a gate without check manifest-coverage is reported, and every check it runs', () => {
  const gate = ['check-npm-cli-pre-build:', '\t$(call run-fhevm-npm,check names)', ''].join('\n');

  assert.deepEqual(check({ ...HOLDING, Makefile: gate }), [
    'TOPOR-06.2 Makefile: no check manifest-coverage',
    'TOPOR-06.2 Makefile: runs before check manifest-coverage: check names',
  ]);
});

test('TOPOR-06: a tree without the Makefile is not decided: it throws, never passes', () => {
  const { Makefile: _, ...withoutMakefile } = HOLDING;

  assert.throws(() => check(withoutMakefile), /Makefile/);
});

test('TOPOR-06 holds on the real tree', () => {
  assert.deepEqual(validateRepositoryRootUse({ workspaceRoot: SOURCE_WORKSPACE }), []);
});
