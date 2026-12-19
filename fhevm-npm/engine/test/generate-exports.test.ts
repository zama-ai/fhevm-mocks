import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { renderExportManifest } from '../base/generate-exports.ts';

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..', '..');

/**
 * A copy of the real workspace manifest, with the export manifest of `generation` written without
 * `outputs.testConsumers`; returns the path of that export manifest.
 */
function withoutTestConsumers(root: string, generation: string): string {
  writeFileSync(join(root, 'npm-manifest.json'), readFileSync(join(SOURCE_WORKSPACE, 'npm-manifest.json')));
  const folder = join(root, 'host-contracts-cleartext', generation);
  mkdirSync(folder, { recursive: true });
  const exportManifest = JSON.parse(
    readFileSync(join(SOURCE_WORKSPACE, 'host-contracts-cleartext', 'v14', 'export.manifest.json'), 'utf8'),
  ) as { outputs: Record<string, unknown> };
  delete exportManifest.outputs['testConsumers'];
  const file = join(folder, 'export.manifest.json');
  writeFileSync(file, JSON.stringify(exportManifest));
  return file;
}

function inTemporaryWorkspace(body: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-generate-exports-'));
  try {
    body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('an export manifest without testConsumers is refused for an npm-published payload (v14)', () => {
  inTemporaryWorkspace((root) => {
    assert.throws(
      () => renderExportManifest(withoutTestConsumers(root, 'v14')),
      /outputs\.testConsumers is missing, but \.\/host-contracts-cleartext\/v14\/pkg is npm-published/,
    );
  });
});

test('an export manifest without testConsumers is accepted for a payload that is not npm-published (v13)', () => {
  inTemporaryWorkspace((root) => {
    const outputs = renderExportManifest(withoutTestConsumers(root, 'v13')).map((output) => output.path);

    assert.ok(outputs.every((path) => !path.includes('test-consumer')));
    assert.ok(outputs.some((path) => path.endsWith(join('pkg', 'ts', 'index.ts'))));
  });
});
