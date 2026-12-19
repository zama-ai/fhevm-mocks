import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import type { NpmManifest } from '../manifest.ts';
import { decideDocsr01, decideDocsr02, decideDocsr03, decideDocsr04 } from '../base/checks/docs-rules.ts';

function withTempWorkspace(run: (workspaceRoot: string) => void): void {
  const workspaceRoot = mkdtempSync(join(tmpdir(), 'fhevm-npm-docs-rules-'));
  try {
    run(workspaceRoot);
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
}

function writeFile(root: string, relPath: string, content: string): void {
  const target = join(root, relPath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content, 'utf8');
}

test('decideDocsr01: tags docs folder (.1), SUMMARY.md (.2), and export-map.json (.3)', () => {
  withTempWorkspace((root) => {
    writeFile(root, 'pkg-owner/docs/index.md', '# Hi\n');
    const manifest: NpmManifest = {
      packageJson: {},
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
        './pkg-owner/pkg': { kind: 'published', type: 'esm', browser: false, member: true },
      },
    };
    const result = decideDocsr01(root, manifest, {
      findDocsFolders: () => ['pkg-owner/docs'],
      listFiles: () => ['docs/index.md'],
      isDirectory: () => false,
      gitIgnores: () => false,
      toolReads: () => [],
      readFile: () => '',
      listReferenceGroups: () => [],
    });
    assert.deepEqual(result.undecided, []);
    assert.ok(result.violations.some((v) => v.subRule === 'DOCSR-01.1'));
    assert.ok(result.violations.some((v) => v.subRule === 'DOCSR-01.2'));
    assert.ok(result.violations.some((v) => v.subRule === 'DOCSR-01.3'));
  });
});

test('decideDocsr02: reports unautomated install/quoted-code/listed-source sub-rules as undecided', () => {
  const result = decideDocsr02();
  assert.deepEqual(result.violations, []);
  assert.ok(result.undecided.some((u) => u.includes('DOCSI-03')));
  assert.ok(result.undecided.some((u) => u.includes('DOCSI-04')));
});

test('decideDocsr03: tags doc-versions as .1, error-pages as .4, and reports .2/.3 undecided', () => {
  const result = decideDocsr03('/unused', {
    syncDocVersions: () => ({ changed: [], violations: ['docs/install.md: drifted version'] }),
    syncErrorPages: () => ({ changed: [], violations: ['docs/reference/errors.md: differs'] }),
  });
  assert.ok(result.violations.some((v) => v.subRule === 'DOCSR-03.1'));
  assert.ok(result.violations.some((v) => v.subRule === 'DOCSR-03.4'));
  assert.ok(result.undecided.some((u) => u.includes('DOCSI-06')));
  assert.ok(result.undecided.some((u) => u.includes('DOCSI-07')));
});

test('decideDocsr04: reports doc-site isolation (.3) and pre-publish doc gate (.4) as undecided', () => {
  const result = decideDocsr04();
  assert.deepEqual(result.violations, []);
  assert.ok(result.undecided.some((u) => u.includes('DOCSI-08')));
  assert.ok(result.undecided.some((u) => u.includes('DOCSI-09')));
});
