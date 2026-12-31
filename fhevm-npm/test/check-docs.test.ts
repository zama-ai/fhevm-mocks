import type { NpmManifest } from '../manifest.ts';
import type { DocsTools, ToolReads } from '../base/checks/docs.ts';
import type { Violation } from '../base/diagnostics.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectDocs } from '../base/checks/docs.ts';

const ROOT = '/repo';
const manifest = { packages: { './lib/plugin/pkg': { kind: 'published' } } } as unknown as NpmManifest;

function _tools(overrides: Partial<DocsTools> & { readonly folders: readonly string[] }): DocsTools {
  return {
    findDocsFolders: () => overrides.folders,
    listFiles: overrides.listFiles ?? (() => ['docs/skills/setup/SKILL.md']),
    isDirectory: overrides.isDirectory ?? (() => true),
    gitIgnores: overrides.gitIgnores ?? (() => false),
    toolReads:
      overrides.toolReads ??
      ((_folder: string, files: readonly string[]): readonly ToolReads[] =>
        files.map((file: string) => ({
          file,
          prettier: false,
          eslint: false,
        }))),
    readFile:
      overrides.readFile ??
      ((path: string) => {
        throw new Error(`unexpected read of ${path}`);
      }),
    listReferenceGroups: overrides.listReferenceGroups ?? (() => []),
  };
}

/**
 * A docs folder with pages: the files of `pages`, written with these contents, next to one skill.
 */
function _withPages(pages: Readonly<Record<string, string>>, groups: readonly string[] = []): DocsTools {
  return _tools({
    folders: ['lib/plugin/docs'],
    listReferenceGroups: () => groups,
    listFiles: () => ['docs/skills/setup/SKILL.md', ...Object.keys(pages).map((page: string) => `docs/${page}`)].sort(),
    readFile: (path: string) => {
      const page = path.replace(/^\/repo\/lib\/plugin\/docs\//, '');
      const text = pages[page];
      if (text === undefined) throw new Error(`unexpected read of ${path}`);
      return text;
    },
  });
}

const _nr99 = (inspection: ReturnType<typeof inspectDocs>): string[][] =>
  inspection.violations
    .filter((violation: Violation) => violation.rule === 'NR-99')
    .map(({ packageKey, message }: Violation) => [packageKey, message]);

test('check docs: a docs folder next to a published pkg/, with skills/, that no tool reads, passes', () => {
  const inspection = inspectDocs(ROOT, manifest, _tools({ folders: ['lib/plugin/docs'] }));
  assert.deepEqual(inspection.violations, []);
  assert.deepEqual(inspection.checkedPaths, ['lib/plugin/docs']);
});

test('check docs: a docs folder anywhere else is refused', () => {
  const inspection = inspectDocs(ROOT, manifest, _tools({ folders: ['lib/plugin/test/docs', 'lib/docs'] }));
  assert.deepEqual(
    inspection.violations.map((violation: Violation) => violation.packageKey),
    ['./lib/plugin/test/docs', './lib/docs'],
  );
  assert.ok(inspection.violations.every((violation: Violation) => violation.rule === 'R-09'));
  assert.match(inspection.violations[0]?.message ?? '', /only at the root of a package, next to its published pkg\//);
});

test('check docs: a docs folder without skills/ is refused', () => {
  const inspection = inspectDocs(
    ROOT,
    manifest,
    _tools({
      folders: ['lib/plugin/docs'],
      isDirectory: (path: string) => !path.endsWith('/skills'),
    }),
  );
  assert.deepEqual(inspection.violations, [
    {
      rule: 'R-09',
      packageKey: './lib/plugin/docs',
      message: 'it has no skills/ folder',
    },
  ]);
});

test('check docs: a docs folder that git ignores is refused', () => {
  const inspection = inspectDocs(
    ROOT,
    manifest,
    _tools({
      folders: ['lib/plugin/docs'],
      gitIgnores: () => true,
    }),
  );
  assert.deepEqual(inspection.violations, [
    {
      rule: 'R-09',
      packageKey: './lib/plugin/docs',
      message: 'git ignores it, and a docs folder is committed',
    },
  ]);
});

test('check docs: a file that Prettier or ESLint reads is refused, and the tools run from the package folder', () => {
  const asked: string[] = [];
  const inspection = inspectDocs(
    ROOT,
    manifest,
    _tools({
      folders: ['lib/plugin/docs'],
      listFiles: () => ['docs/skills/setup/SKILL.md', 'docs/skills/setup/files/hardhat.config.ts'],
      toolReads: (folder: string, files: readonly string[]) => {
        asked.push(folder);
        return [
          {
            file: files[0] ?? '',
            prettier: true,
            eslint: false,
          },
          {
            file: files[1] ?? '',
            prettier: false,
            eslint: true,
          },
        ];
      },
    }),
  );
  assert.deepEqual(asked, ['/repo/lib/plugin']);
  assert.deepEqual(
    inspection.violations.map((violation: Violation) => [violation.packageKey, violation.message.split(':')[0]]),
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
    _withPages({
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
        pages: {
          'index.md': 'plugin/README.md',
          'guides/encrypt-inputs.md': 'plugin/guides/encrypt-inputs.md',
        },
        outside: {},
      }),
    }),
  );
  assert.deepEqual(inspection.violations, []);
});

test('check docs: a docs folder with only skills/ has no SUMMARY.md to check', () => {
  assert.deepEqual(inspectDocs(ROOT, manifest, _tools({ folders: ['lib/plugin/docs'] })).violations, []);
});

test('check docs: pages without SUMMARY.md are refused', () => {
  assert.deepEqual(_nr99(inspectDocs(ROOT, manifest, _withPages({ 'index.md': '# Overview\n' }))), [
    ['./lib/plugin/docs', 'it has pages but no SUMMARY.md'],
  ]);
});

test('check docs: a section heading outside NR-99, twice, or out of its order is refused', () => {
  const inspection = inspectDocs(
    ROOT,
    manifest,
    _withPages({
      'SUMMARY.md': ['## Guides', '## Introduction', '## Recipes', '## Guides', '- [Overview](index.md)'].join('\n'),
      'index.md': '# Overview\n',
    }),
  );
  assert.deepEqual(_nr99(inspection), [
    ['./lib/plugin/docs/SUMMARY.md', '2: the section Introduction comes after Guides, against the order of NR-99'],
    ['./lib/plugin/docs/SUMMARY.md', '3: Recipes is not a section of NR-99'],
    ['./lib/plugin/docs/SUMMARY.md', '4: the section Guides comes twice'],
  ]);
});

test('check docs: a page that SUMMARY.md does not list, lists twice, lists before a section, or that does not exist is refused', () => {
  const inspection = inspectDocs(
    ROOT,
    manifest,
    _withPages({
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
  assert.deepEqual(_nr99(inspection), [
    ['./lib/plugin/docs/SUMMARY.md', '1: early.md is listed before the first section heading'],
    ['./lib/plugin/docs/SUMMARY.md', '4: index.md is listed twice'],
    ['./lib/plugin/docs/SUMMARY.md', '5: gone.md does not exist'],
    ['./lib/plugin/docs/SUMMARY.md', '6: skills/setup/SKILL.md is not a page: skills/ holds no page'],
    ['./lib/plugin/docs/orphan.md', 'SUMMARY.md does not list it'],
  ]);
});

const _nr106 = (inspection: ReturnType<typeof inspectDocs>): string[][] =>
  inspection.violations
    .filter((violation: Violation) => violation.rule === 'NR-106')
    .map(({ packageKey, message }: Violation) => [packageKey, message]);

const SUMMARY = ['## Introduction', '- [Overview](index.md)', '## Guides', '- [Guide](guides/guide.md)'].join('\n');

test('check docs: pages without export-map.json are refused', () => {
  const inspection = inspectDocs(
    ROOT,
    manifest,
    _withPages({
      'SUMMARY.md': SUMMARY,
      'index.md': '# O\n',
      'guides/guide.md': '# G\n',
    }),
  );
  assert.deepEqual(_nr106(inspection), [['./lib/plugin/docs', 'it has pages but no export-map.json']]);
});

test('check docs: a complete export map, with the reference and the outside pages, passes', () => {
  const inspection = inspectDocs(
    ROOT,
    manifest,
    _withPages(
      {
        'SUMMARY.md': SUMMARY,
        'index.md': '# O\n',
        'guides/guide.md': '# G\n',
        'export-map.json': JSON.stringify({
          target: 'docs/solidity-guides',
          root: 'plugin',
          pages: {
            'index.md': 'plugin/README.md',
            'guides/guide.md': 'plugin/guides/guide.md',
          },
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
    _withPages(
      {
        'SUMMARY.md': SUMMARY,
        'index.md': '# O\n',
        'guides/guide.md': '# G\n',
        'export-map.json': JSON.stringify({
          target: 'docs/solidity-guides',
          root: 'plugin',
          pages: {
            'index.md': 'plugin/README.md',
            'gone.md': 'plugin/README.md',
            'SUMMARY.md': '../out.md',
          },
          reference: { encrypt: 'plugin/api.txt' },
          outside: { 'handles.md': 'http://example.com/handles' },
        }),
      },
      ['decrypt', 'encrypt'],
    ),
  );
  assert.deepEqual(_nr106(inspection), [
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

test('check docs: an export map that is not JSON, or has no target folder, is refused', () => {
  const broken = inspectDocs(
    ROOT,
    manifest,
    _withPages({
      'SUMMARY.md': SUMMARY,
      'index.md': '# O\n',
      'guides/guide.md': '# G\n',
      'export-map.json': '{',
    }),
  );
  assert.equal(_nr106(broken)[0]?.[1]?.startsWith('export-map.json is not JSON'), true);
  const noTarget = inspectDocs(
    ROOT,
    manifest,
    _withPages({
      'SUMMARY.md': SUMMARY,
      'index.md': '# O\n',
      'guides/guide.md': '# G\n',
      'export-map.json': JSON.stringify({
        root: 'plugin',
        pages: {},
        outside: {},
      }),
    }),
  );
  assert.deepEqual(_nr106(noTarget)[0], [
    './lib/plugin/docs/export-map.json',
    'target: the folder of the space in zama-ai/fhevm, as docs/solidity-guides, is missing',
  ]);
});

test('check docs: every target lands under the root of the product, and the map names the root', () => {
  const outsideRoot = inspectDocs(
    ROOT,
    manifest,
    _withPages(
      {
        'SUMMARY.md': SUMMARY,
        'index.md': '# O\n',
        'guides/guide.md': '# G\n',
        'export-map.json': JSON.stringify({
          target: 'docs/solidity-guides',
          root: 'plugin',
          pages: {
            'index.md': 'plugin/README.md',
            'guides/guide.md': 'getting-started/guide.md',
          },
          reference: { decrypt: 'other/decrypt.md' },
          outside: {},
        }),
      },
      ['decrypt'],
    ),
  );
  assert.deepEqual(_nr106(outsideRoot), [
    ['./lib/plugin/docs/export-map.json', 'pages: getting-started/guide.md is outside the root plugin/'],
    ['./lib/plugin/docs/export-map.json', 'reference: other/decrypt.md is outside the root plugin/'],
  ]);
  const noRoot = inspectDocs(
    ROOT,
    manifest,
    _withPages({
      'SUMMARY.md': SUMMARY,
      'index.md': '# O\n',
      'guides/guide.md': '# G\n',
      'export-map.json': JSON.stringify({
        target: 'docs/solidity-guides',
        pages: {
          'index.md': 'plugin/README.md',
          'guides/guide.md': 'plugin/guides/guide.md',
        },
        outside: {},
      }),
    }),
  );
  assert.deepEqual(_nr106(noRoot), [
    [
      './lib/plugin/docs/export-map.json',
      'root: the folder of the space that holds the whole doc of the product, as foundry, is missing',
    ],
  ]);
});
