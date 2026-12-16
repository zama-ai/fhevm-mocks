import assert from 'node:assert/strict';
import test from 'node:test';

import type { NpmManifest } from '../manifest.ts';
import { type DocsTools, type ReferenceApi, type ToolReads, inspectDocs } from '../base/checks/docs.ts';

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
    listReferenceGroups: overrides.listReferenceGroups ?? (() => []),
    readReferenceGroup: overrides.readReferenceGroup ?? (() => []),
  };
}

/**
 * A docs folder with pages: the files of `pages`, written with these contents, next to one skill. `groups` are the
 * groups of the reference, and `apis` the `api` block of the elements of each.
 */
function withPages(
  pages: Readonly<Record<string, string>>,
  groups: readonly string[] = [],
  apis: Readonly<Record<string, readonly ReferenceApi[]>> = {},
): DocsTools {
  return tools({
    folders: ['lib/plugin/docs'],
    listReferenceGroups: () => groups,
    readReferenceGroup: (_root, _folder, group) => apis[group] ?? [],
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
        '## Introduction',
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
      'export-map.json': JSON.stringify({
        target: 'docs/solidity-guides',
        root: 'plugin',
        pages: { 'index.md': 'plugin/README.md', 'guides/encrypt-inputs.md': 'plugin/guides/encrypt-inputs.md' },
        outside: {},
      }),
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
      'SUMMARY.md': ['## Guides', '## Introduction', '## Recipes', '## Guides', '- [Overview](index.md)'].join('\n'),
      'index.md': '# Overview\n',
    }),
  );
  assert.deepEqual(nr99(inspection), [
    ['./lib/plugin/docs/SUMMARY.md', '2: the section Introduction comes after Guides, against the order of NR-99'],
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
        '## Introduction',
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

const nr106 = (inspection: ReturnType<typeof inspectDocs>) =>
  inspection.violations
    .filter((violation) => violation.rule === 'NR-106')
    .map(({ packageKey, message }) => [packageKey, message]);

const SUMMARY = ['## Introduction', '- [Overview](index.md)', '## Guides', '- [Guide](guides/guide.md)'].join('\n');

test('check docs: pages without export-map.json are refused', () => {
  const inspection = inspectDocs(
    ROOT,
    manifest,
    withPages({ 'SUMMARY.md': SUMMARY, 'index.md': '# O\n', 'guides/guide.md': '# G\n' }),
  );
  assert.deepEqual(nr106(inspection), [['./lib/plugin/docs', 'it has pages but no export-map.json']]);
});

test('check docs: a complete export map, with the reference and the outside pages, passes', () => {
  const inspection = inspectDocs(
    ROOT,
    manifest,
    withPages(
      {
        'SUMMARY.md': SUMMARY,
        'index.md': '# O\n',
        'guides/guide.md': '# G\n',
        'export-map.json': JSON.stringify({
          target: 'docs/solidity-guides',
          root: 'plugin',
          pages: { 'index.md': 'plugin/README.md', 'guides/guide.md': 'plugin/guides/guide.md' },
          reference: { decrypt: 'plugin/reference/api/decrypt.md' },
          referenceOverview: 'plugin/reference/api/README.md',
          outside: {
            'solidity-guides/handles.md': 'https://docs.zama.org/protocol/solidity-guides/smart-contract/handles',
          },
        }),
      },
      ['decrypt'],
    ),
  );
  assert.deepEqual(inspection.violations, []);
});

test('check docs: a page with no target, a target that is no page, a bad target, or a shared target is refused', () => {
  const inspection = inspectDocs(
    ROOT,
    manifest,
    withPages(
      {
        'SUMMARY.md': SUMMARY,
        'index.md': '# O\n',
        'guides/guide.md': '# G\n',
        'export-map.json': JSON.stringify({
          target: 'docs/solidity-guides',
          root: 'plugin',
          pages: { 'index.md': 'plugin/README.md', 'gone.md': 'plugin/README.md', 'SUMMARY.md': '../out.md' },
          reference: { encrypt: 'plugin/api.txt' },
          outside: { 'handles.md': 'http://example.com/handles' },
        }),
      },
      ['decrypt', 'encrypt'],
    ),
  );
  assert.deepEqual(nr106(inspection), [
    ['./lib/plugin/docs/export-map.json', 'pages: gone.md is not a page of the docs folder'],
    ['./lib/plugin/docs/export-map.json', 'plugin/README.md is the target of index.md and gone.md'],
    ['./lib/plugin/docs/export-map.json', 'pages: SUMMARY.md is not a page of the docs folder'],
    ['./lib/plugin/docs/export-map.json', 'pages: ../out.md is not a relative .md path inside the space'],
    ['./lib/plugin/docs/export-map.json', 'reference: plugin/api.txt is not a relative .md path inside the space'],
    ['./lib/plugin/docs/export-map.json', 'outside: handles.md is not <space>/<file>.md'],
    [
      './lib/plugin/docs/export-map.json',
      'outside: http://example.com/handles is not a page of https://docs.zama.org/',
    ],
    ['./lib/plugin/docs/guides/guide.md', 'export-map.json gives it no target'],
    ['./lib/plugin/docs/export-map.json', 'reference: the group decrypt has no target'],
  ]);
});

/** The pages of a docs folder whose export map gives the groups of the reference these targets. */
const withReference = (
  reference: Readonly<Record<string, string>>,
  apis: Readonly<Record<string, readonly ReferenceApi[]>>,
): DocsTools =>
  withPages(
    {
      'SUMMARY.md': SUMMARY,
      'index.md': '# O\n',
      'guides/guide.md': '# G\n',
      'export-map.json': JSON.stringify({
        target: 'docs/solidity-guides',
        root: 'plugin',
        pages: { 'index.md': 'plugin/README.md', 'guides/guide.md': 'plugin/guides/guide.md' },
        reference,
        referenceOverview: 'plugin/reference/api/README.md',
        outside: {},
      }),
    },
    Object.keys(apis),
    apis,
  );

test('check docs: a group of one constant shares the page of the group that its type declares', () => {
  const page = 'plugin/reference/api/fhevm.md';
  const inspection = inspectDocs(
    ROOT,
    manifest,
    withReference(
      { base: page, fhevm: page },
      {
        base: [{ kind: 'constant', contract: 'StdFhevmBase', type: 'IFhevm' }],
        fhevm: [{ contract: 'IFhevm' }, { contract: 'IFhevm' }],
      },
    ),
  );
  assert.deepEqual(inspection.violations, []);
});

test('check docs: a group of one constant on the page of a group that its type does not declare is refused', () => {
  const page = 'plugin/reference/api/decrypt.md';
  const inspection = inspectDocs(
    ROOT,
    manifest,
    withReference(
      { decrypt: page, base: page },
      {
        base: [{ kind: 'constant', contract: 'StdFhevmBase', type: 'IFhevm' }],
        decrypt: [{ contract: 'StdFhevmDecrypt' }],
      },
    ),
  );
  assert.deepEqual(nr106(inspection), [
    ['./lib/plugin/docs/export-map.json', `${page} is the target of the group decrypt and the group base`],
  ]);
});

test('check docs: two groups of functions on one page are refused, even when one has a constant', () => {
  const page = 'plugin/reference/api/fhevm.md';
  const inspection = inspectDocs(
    ROOT,
    manifest,
    withReference(
      { base: page, fhevm: page },
      {
        base: [{ kind: 'constant', contract: 'StdFhevmBase', type: 'IFhevm' }, { contract: 'StdFhevmBase' }],
        fhevm: [{ contract: 'IFhevm' }],
      },
    ),
  );
  assert.deepEqual(nr106(inspection), [
    ['./lib/plugin/docs/export-map.json', `${page} is the target of the group base and the group fhevm`],
  ]);
});

test('check docs: an export map that is not JSON, or has no target folder, is refused', () => {
  const broken = inspectDocs(
    ROOT,
    manifest,
    withPages({ 'SUMMARY.md': SUMMARY, 'index.md': '# O\n', 'guides/guide.md': '# G\n', 'export-map.json': '{' }),
  );
  assert.equal(nr106(broken)[0]?.[1]?.startsWith('export-map.json is not JSON'), true);
  const noTarget = inspectDocs(
    ROOT,
    manifest,
    withPages({
      'SUMMARY.md': SUMMARY,
      'index.md': '# O\n',
      'guides/guide.md': '# G\n',
      'export-map.json': JSON.stringify({ root: 'plugin', pages: {}, outside: {} }),
    }),
  );
  assert.deepEqual(nr106(noTarget)[0], [
    './lib/plugin/docs/export-map.json',
    'target: the folder of the space in zama-ai/fhevm, as docs/solidity-guides, is missing',
  ]);
});

test('check docs: every target lands under the root of the product, and the map names the root', () => {
  const outsideRoot = inspectDocs(
    ROOT,
    manifest,
    withPages(
      {
        'SUMMARY.md': SUMMARY,
        'index.md': '# O\n',
        'guides/guide.md': '# G\n',
        'export-map.json': JSON.stringify({
          target: 'docs/solidity-guides',
          root: 'plugin',
          pages: { 'index.md': 'plugin/README.md', 'guides/guide.md': 'getting-started/guide.md' },
          reference: { decrypt: 'other/decrypt.md' },
          outside: {},
        }),
      },
      ['decrypt'],
    ),
  );
  assert.deepEqual(nr106(outsideRoot), [
    ['./lib/plugin/docs/export-map.json', 'pages: getting-started/guide.md is outside the root plugin/'],
    ['./lib/plugin/docs/export-map.json', 'reference: other/decrypt.md is outside the root plugin/'],
  ]);
  const noRoot = inspectDocs(
    ROOT,
    manifest,
    withPages({
      'SUMMARY.md': SUMMARY,
      'index.md': '# O\n',
      'guides/guide.md': '# G\n',
      'export-map.json': JSON.stringify({
        target: 'docs/solidity-guides',
        pages: { 'index.md': 'plugin/README.md', 'guides/guide.md': 'plugin/guides/guide.md' },
        outside: {},
      }),
    }),
  );
  assert.deepEqual(nr106(noRoot), [
    [
      './lib/plugin/docs/export-map.json',
      'root: the folder of the space that holds the whole doc of the product, as foundry, is missing',
    ],
  ]);
});
