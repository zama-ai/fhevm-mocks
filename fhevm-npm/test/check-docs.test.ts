import assert from 'node:assert/strict';
import test from 'node:test';

import type { NpmManifest } from '../manifest.ts';
import { type DocsTools, type ToolReads, inspectDocs } from '../base/checks/docs.ts';

const ROOT = '/repo';
const manifest = { packages: { './lib/plugin/pkg': { kind: 'published' } } } as unknown as NpmManifest;

function tools(overrides: Partial<DocsTools> & { folders: readonly string[] }): DocsTools {
  return {
    findDocsFolders: () => overrides.folders,
    listFiles: overrides.listFiles ?? (() => ['docs/skills/setup/SKILL.md']),
    isDirectory: overrides.isDirectory ?? (() => true),
    gitIgnores: overrides.gitIgnores ?? (() => false),
    toolReads:
      overrides.toolReads ??
      ((_folder, files): readonly ToolReads[] => files.map((file) => ({ file, prettier: false, eslint: false }))),
    readFile:
      overrides.readFile ??
      ((path) => {
        throw new Error(`unexpected read of ${path}`);
      }),
  };
}

/** A docs folder with pages: the files of `pages`, written with these contents, next to one skill. */
function withPages(pages: Readonly<Record<string, string>>): DocsTools {
  return tools({
    folders: ['lib/plugin/docs'],
    listFiles: () => ['docs/skills/setup/SKILL.md', ...Object.keys(pages).map((page) => `docs/${page}`)].sort(),
    readFile: (path) => {
      const page = path.replace(/^\/repo\/lib\/plugin\/docs\//, '');
      const text = pages[page];
      if (text === undefined) throw new Error(`unexpected read of ${path}`);
      return text;
    },
  });
}

const nr99 = (inspection: ReturnType<typeof inspectDocs>) =>
  inspection.violations
    .filter((violation) => violation.rule === 'NR-99')
    .map(({ packageKey, message }) => [packageKey, message]);

test('check docs: a docs folder next to a published pkg/, with skills/, that no tool reads, passes', () => {
  const inspection = inspectDocs(ROOT, manifest, tools({ folders: ['lib/plugin/docs'] }));
  assert.deepEqual(inspection.violations, []);
  assert.deepEqual(inspection.checkedPaths, ['lib/plugin/docs']);
});

test('check docs: a docs folder anywhere else is refused', () => {
  const inspection = inspectDocs(ROOT, manifest, tools({ folders: ['lib/plugin/test/docs', 'lib/docs'] }));
  assert.deepEqual(
    inspection.violations.map((violation) => violation.packageKey),
    ['./lib/plugin/test/docs', './lib/docs'],
  );
  assert.ok(inspection.violations.every((violation) => violation.rule === 'R-09'));
  assert.match(inspection.violations[0]?.message ?? '', /only at the root of a package, next to its published pkg\//);
});

test('check docs: a docs folder without skills/ is refused', () => {
  const inspection = inspectDocs(
    ROOT,
    manifest,
    tools({ folders: ['lib/plugin/docs'], isDirectory: (path) => !path.endsWith('/skills') }),
  );
  assert.deepEqual(inspection.violations, [
    { rule: 'R-09', packageKey: './lib/plugin/docs', message: 'it has no skills/ folder' },
  ]);
});

test('check docs: a docs folder that git ignores is refused', () => {
  const inspection = inspectDocs(ROOT, manifest, tools({ folders: ['lib/plugin/docs'], gitIgnores: () => true }));
  assert.deepEqual(inspection.violations, [
    { rule: 'R-09', packageKey: './lib/plugin/docs', message: 'git ignores it, and a docs folder is committed' },
  ]);
});

test('check docs: a file that Prettier or ESLint reads is refused, and the tools run from the package folder', () => {
  const asked: string[] = [];
  const inspection = inspectDocs(
    ROOT,
    manifest,
    tools({
      folders: ['lib/plugin/docs'],
      listFiles: () => ['docs/skills/setup/SKILL.md', 'docs/skills/setup/files/hardhat.config.ts'],
      toolReads: (folder, files) => {
        asked.push(folder);
        return [
          { file: files[0] ?? '', prettier: true, eslint: false },
          { file: files[1] ?? '', prettier: false, eslint: true },
        ];
      },
    }),
  );
  assert.deepEqual(asked, ['/repo/lib/plugin']);
  assert.deepEqual(
    inspection.violations.map((violation) => [violation.packageKey, violation.message.split(':')[0]]),
    [
      ['./lib/plugin/docs/skills/setup/SKILL.md', 'Prettier reads it'],
      ['./lib/plugin/docs/skills/setup/files/hardhat.config.ts', 'ESLint reads it'],
    ],
  );
});

test('check docs: pages that SUMMARY.md lists, under sections of NR-99 in their order, pass', () => {
  const inspection = inspectDocs(
    ROOT,
    manifest,
    withPages({
      'SUMMARY.md': [
        '# Summary',
        '',
        '## Overview',
        '',
        '- [Overview](index.md)',
        '',
        '## Guides',
        '',
        '- Testing',
        '  - [Encrypt inputs](guides/encrypt-inputs.md)',
        '',
        '## Reference',
        '',
        '- [API](../reference/)',
        '',
      ].join('\n'),
      'index.md': '# Overview\n',
      'guides/encrypt-inputs.md': '# Encrypt inputs\n',
    }),
  );
  assert.deepEqual(inspection.violations, []);
});

test('check docs: a docs folder with only skills/ has no SUMMARY.md to check', () => {
  assert.deepEqual(inspectDocs(ROOT, manifest, tools({ folders: ['lib/plugin/docs'] })).violations, []);
});

test('check docs: pages without SUMMARY.md are refused', () => {
  assert.deepEqual(nr99(inspectDocs(ROOT, manifest, withPages({ 'index.md': '# Overview\n' }))), [
    ['./lib/plugin/docs', 'it has pages but no SUMMARY.md'],
  ]);
});

test('check docs: a section heading outside NR-99, twice, or out of its order is refused', () => {
  const inspection = inspectDocs(
    ROOT,
    manifest,
    withPages({
      'SUMMARY.md': ['## Guides', '## Overview', '## Recipes', '## Guides', '- [Overview](index.md)'].join('\n'),
      'index.md': '# Overview\n',
    }),
  );
  assert.deepEqual(nr99(inspection), [
    ['./lib/plugin/docs/SUMMARY.md', '2: the section Overview comes after Guides, against the order of NR-99'],
    ['./lib/plugin/docs/SUMMARY.md', '3: Recipes is not a section of NR-99'],
    ['./lib/plugin/docs/SUMMARY.md', '4: the section Guides comes twice'],
  ]);
});

test('check docs: a page that SUMMARY.md does not list, lists twice, lists before a section, or that does not exist is refused', () => {
  const inspection = inspectDocs(
    ROOT,
    manifest,
    withPages({
      'SUMMARY.md': [
        '- [Early](early.md)',
        '## Overview',
        '- [Overview](index.md)',
        '- [Again](index.md)',
        '- [Gone](gone.md)',
        '- [Skill](skills/setup/SKILL.md)',
      ].join('\n'),
      'early.md': '# Early\n',
      'index.md': '# Overview\n',
      'orphan.md': '# Orphan\n',
    }),
  );
  assert.deepEqual(nr99(inspection), [
    ['./lib/plugin/docs/SUMMARY.md', '1: early.md is listed before the first section heading'],
    ['./lib/plugin/docs/SUMMARY.md', '4: index.md is listed twice'],
    ['./lib/plugin/docs/SUMMARY.md', '5: gone.md does not exist'],
    ['./lib/plugin/docs/SUMMARY.md', '6: skills/setup/SKILL.md is not a page: skills/ holds no page'],
    ['./lib/plugin/docs/orphan.md', 'SUMMARY.md does not list it'],
  ]);
});
