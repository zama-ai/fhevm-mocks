import type { Violation } from '../base/diagnostics.ts';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { inspectCommitScope, pathsOfPorcelainLine } from '../base/checks/commit-scope.ts';
import { commitAll, writeWorkspaceFile } from './helpers.ts';

test('flags every pending change outside the sdk workspace, both sides of a rename included', () => {
  const porcelain = [
    ' M sdk/fhevm-npm/cli-options.ts',
    '?? sdk/new-file.ts',
    'A  sdk/host-contracts-cleartext/v12/package.json',
    ' M relayer/src/main.rs',
    'R  sdk/old.ts -> host-contracts/new.ts',
    '?? "sdk/with space.md"',
  ].join('\n');

  const inspection = inspectCommitScope(
    '/repo/sdk',
    () => porcelain,
    () => '/repo',
  );

  assert.equal(inspection.checkedFileKeys.length, 7);
  assert.deepEqual(
    inspection.violations.map((violation) => violation.packageKey),
    ['./relayer/src/main.rs', './host-contracts/new.ts'],
  );
  assert.match(inspection.violations[0]?.message ?? '', /outside the sdk workspace \('sdk\/'\)/);
});

test('passes with no pending changes, and when the workspace is the repository root', () => {
  assert.deepEqual(
    inspectCommitScope(
      '/repo/sdk',
      () => '',
      () => '/repo',
    ).violations,
    [],
  );
  // Workspace == repo root: nothing can be outside it.
  assert.deepEqual(
    inspectCommitScope(
      '/repo',
      () => ' M anything/at/all.ts\n',
      () => '/repo',
    ).violations,
    [],
  );
});

test('parses porcelain rename and quoted paths', () => {
  assert.deepEqual(pathsOfPorcelainLine('R  a/old.ts -> b/new.ts'), ['a/old.ts', 'b/new.ts']);
  assert.deepEqual(pathsOfPorcelainLine('?? "sdk/with space.md"'), ['sdk/with space.md']);
  assert.deepEqual(pathsOfPorcelainLine(' M sdk/plain.ts'), ['sdk/plain.ts']);
});

test('below the repository root: only a pending change outside the workspace fails', () => {
  const repository = mkdtempSync(join(tmpdir(), 'fhevm-npm-commit-scope-'));
  const workspace = join(repository, 'sdk');
  try {
    writeWorkspaceFile({
      workspace: repository,
      path: 'README.md',
      text: 'one\n',
    });
    writeWorkspaceFile({
      workspace,
      path: 'inside.ts',
      text: 'one\n',
    });
    commitAll({
      repository,
      message: 'base',
    });

    writeWorkspaceFile({
      workspace: repository,
      path: 'outside.ts',
      text: 'new\n',
    });
    writeWorkspaceFile({
      workspace,
      path: 'inside.ts',
      text: 'two\n',
    });

    const inspection = inspectCommitScope(workspace);
    assert.deepEqual(inspection.checkedFileKeys.slice().sort(), ['outside.ts', 'sdk/inside.ts']);
    assert.deepEqual(
      inspection.violations.map((violation: Violation) => violation.packageKey),
      ['./outside.ts'],
    );
  } finally {
    rmSync(repository, { recursive: true, force: true });
  }
});
