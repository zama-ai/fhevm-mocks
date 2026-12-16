// readSummary of scripts/summary.mjs: the sections, groups, pages and descriptions of a SUMMARY.md.
//
// Run with `npm test` in docs-site/.

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { readSummary } from '../scripts/summary.mjs';

/** The sections of a SUMMARY.md written from `lines`. */
function summaryOf(lines) {
  const file = join(mkdtempSync(join(tmpdir(), 'summary-')), 'SUMMARY.md');
  writeFileSync(file, `${lines.join('\n')}\n`);
  return readSummary(file);
}

test('a page with no description has none', () => {
  const [section] = summaryOf(['## Guides', '', '- [Run in CI](guides/run-in-ci.md)']);
  assert.deepEqual(section.items, [{ text: 'Run in CI', path: 'guides/run-in-ci.md' }]);
});

test('a page takes the description written after its link', () => {
  const [section] = summaryOf(['## Guides', '', '- [Run in CI](guides/run-in-ci.md): run fork tests in their own job.']);
  assert.deepEqual(section.items, [
    { text: 'Run in CI', path: 'guides/run-in-ci.md', description: 'run fork tests in their own job.' },
  ]);
});

test('a group takes the description written after its name', () => {
  const [section] = summaryOf([
    '## Guides',
    '',
    '- Testing: encrypt inputs and decrypt results.',
    '  - [Encrypt inputs](guides/testing/encrypt-inputs.md)',
  ]);
  assert.deepEqual(section.items, [
    {
      text: 'Testing',
      description: 'encrypt inputs and decrypt results.',
      items: [{ text: 'Encrypt inputs', path: 'guides/testing/encrypt-inputs.md' }],
    },
  ]);
});

test('a group with no description has none', () => {
  const [section] = summaryOf(['## Guides', '', '- Testing', '  - [Encrypt inputs](guides/testing/encrypt-inputs.md)']);
  assert.equal(section.items[0].text, 'Testing');
  assert.equal(section.items[0].description, undefined);
});

test('a description keeps its line breaks: each indented line under an entry continues it', () => {
  const [section] = summaryOf([
    '## Guides',
    '',
    '- Forking: run your tests on a fork',
    '  of a chain.',
    '  - [Fork anvil](guides/forking/fork-anvil.md): test on a local anvil node or a remote node that',
    '    keeps the cleartext stack between runs.',
    '- [Run in CI](guides/run-in-ci.md): run in-memory tests',
    '  on every push.',
  ]);
  const [forking, ci] = section.items;
  assert.equal(forking.description, 'run your tests on a fork\nof a chain.');
  assert.equal(forking.items[0].description, 'test on a local anvil node or a remote node that\nkeeps the cleartext stack between runs.');
  assert.equal(ci.description, 'run in-memory tests\non every push.');
});
