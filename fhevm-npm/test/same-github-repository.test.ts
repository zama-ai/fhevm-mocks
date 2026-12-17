import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';

import { celFacts } from '../base/cel/facts.ts';
import { celFindings, readCelRules } from '../base/cel/rules.ts';
import { type NpmManifest, loadNpmManifest } from '../manifest.ts';

const SOURCE_WORKSPACE: string = join(import.meta.dirname, '..', '..');

/** The entry keys that NR-42c (VENDR-01.5) reports on `manifest`. */
function nr42cFindings(manifest: NpmManifest): string[] {
  const facts: unknown = celFacts(SOURCE_WORKSPACE, manifest);

  return celFindings(readCelRules(SOURCE_WORKSPACE), facts as Parameters<typeof celFindings>[1])
    .filter((violation) => violation.message.startsWith('NR-42c:'))
    .map((violation) => violation.packageKey);
}

test('NR-42c: one GitHub repository spelled in another case is still one repository (VENDD-06)', () => {
  const manifest: NpmManifest = structuredClone(loadNpmManifest(join(SOURCE_WORKSPACE, 'npm-manifest.json')));
  const element = (manifest.packages['./host-contracts-cleartext/v14/pkg']?.vendored ?? []).find(
    (each) => typeof each.source === 'object',
  );
  assert.ok(element !== undefined && typeof element.source === 'object');
  const source = element.source as { repository: string; commit: string };
  source.repository = source.repository.toUpperCase().replace(/^HTTPS:\/\/GITHUB\.COM/, 'https://github.com');
  source.commit = '0'.repeat(40);

  assert.deepEqual(nr42cFindings(manifest), ['./host-contracts-cleartext/v14', './host-contracts-cleartext/v14/pkg']);
});
