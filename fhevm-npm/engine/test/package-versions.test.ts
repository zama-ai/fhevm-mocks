import assert from 'node:assert/strict';
import test from 'node:test';

import { formatPackageVersions, packageVersionEntries, withCentralVersions } from '../base/package-versions.ts';
import { GIT_ONLY_DISTRIBUTION, loadedPackage, NPM_DISTRIBUTION } from './helpers.ts';

const packages = [
  loadedPackage(
    './b/pkg',
    { kind: 'published', name: '@fhevm/b', member: true, distribution: NPM_DISTRIBUTION },
    {
      name: '@fhevm/b',
      version: '1.2.3',
      repository: { type: 'git', url: 'git+https://github.com/zama-ai/b-local.git' },
    },
  ),
  loadedPackage(
    './a/pkg',
    {
      kind: 'published',
      name: 'template',
      member: true,
      distribution: GIT_ONLY_DISTRIBUTION,
    },
    { name: 'template', version: '0.0.0' },
  ),
  loadedPackage(
    './c/pkg',
    {
      kind: 'published',
      name: '@fhevm/c',
      member: false,
      distribution: {
        ...NPM_DISTRIBUTION,
        git: {
          repository: 'https://github.com/zama-ai/c',
          content: { kind: 'tree' },
          history: { layout: 'lines', since: '0.13.0' },
          sync: { mode: 'one-way' },
        },
      },
    },
    { name: '@fhevm/c', version: '0.13.0' },
  ),
  loadedPackage('./a', { kind: 'dev', name: '@fhevm/a-dev', private: true, member: true }, { name: '@fhevm/a-dev' }),
];

test('only published payloads are listed, sorted by key, with their channels', () => {
  const entries = packageVersionEntries(packages);
  assert.deepEqual(
    entries.map((e) => [
      e.key,
      e.name,
      e.version,
      e.channels.join('+'),
      e.gitRepository,
      e.gitSyncMode,
      e.gitContentKind,
    ]),
    [
      ['./a/pkg', 'template', '0.0.0', 'git:two-way', 'https://github.com/example/template', 'two-way', 'rendered'],
      ['./b/pkg', '@fhevm/b', '1.2.3', 'npm', undefined, undefined, undefined],
      ['./c/pkg', '@fhevm/c', '0.13.0', 'npm+git:one-way', 'https://github.com/zama-ai/c', 'one-way', 'tree'],
    ],
  );
});

test('the channels are the destinations distribution names: none without it, npm:none when not released here', () => {
  const entries = packageVersionEntries([
    loadedPackage('./copy/pkg', { kind: 'published', name: '@fhevm/copy', member: false }, { name: '@fhevm/copy' }),
    loadedPackage(
      './old/pkg',
      { kind: 'published', name: '@fhevm/old', member: true, distribution: { npm: { release: 'none' } } },
      { name: '@fhevm/old' },
    ),
  ]);
  assert.deepEqual(
    entries.map((e) => [e.key, e.channels]),
    [
      ['./copy/pkg', []],
      ['./old/pkg', ['npm:none']],
    ],
  );
});

test('the table is aligned and carries a header', () => {
  const lines = formatPackageVersions(packageVersionEntries(packages)).split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[0] ?? '', /^package\s+name\s+version\s+distribution\s+git$/);
  assert.match(
    lines[1] ?? '',
    /^\.\/a\/pkg\s+template\s+0\.0\.0\s+git:two-way\s+https:\/\/github\.com\/example\/template$/,
  );
  assert.match(lines[2] ?? '', /^\.\/b\/pkg\s+@fhevm\/b\s+1\.2\.3\s+npm$/);
  assert.match(
    lines[3] ?? '',
    /^\.\/c\/pkg\s+@fhevm\/c\s+0\.13\.0\s+npm\+git:one-way\s+https:\/\/github\.com\/zama-ai\/c$/,
  );
});

test('the central column appears beside the derived version once sdk/versions.json is loaded', () => {
  const entries = withCentralVersions(packageVersionEntries(packages), {
    $schema: './fhevm-npm/schemas/versions.schema.json',
    schemaVersion: 1,
    packages: { './b/pkg': '1.2.4' },
  });
  const lines = formatPackageVersions(entries).split('\n');
  assert.match(lines[0] ?? '', /^package\s+name\s+central\s+version\s+distribution\s+git$/);
  // Central and derived disagree here; the list shows both and leaves the verdict to `version check`.
  assert.match(lines[2] ?? '', /^\.\/b\/pkg\s+@fhevm\/b\s+1\.2\.4\s+1\.2\.3\s+npm$/);
  // A payload the file does not list shows '-', never a guess.
  assert.match(lines[1] ?? '', /\s-\s/);
});

test('--check-npmjs classifies each npm-distributed entry from the registry answer', async () => {
  const { checkNpmjs, formatCheckedPackageVersions, npmjsPackageUrl } = await import('../base/package-versions.ts');
  const registry: Record<string, { status: number; body: unknown }> = {
    [npmjsPackageUrl('@fhevm/b')]: {
      status: 200,
      body: {
        'dist-tags': { latest: '1.2.3' },
        time: { '1.2.3': '2026-01-31T13:15:05.139Z' },
        versions: {
          '1.2.3': { gitHead: 'abc123', repository: { type: 'git', url: 'git+https://github.com/zama-ai/b.git' } },
        },
      },
    },
    [npmjsPackageUrl('@fhevm/c')]: {
      status: 200,
      body: { 'dist-tags': { latest: '0.12.0' }, versions: { '0.12.0': {} } },
    },
  };
  const seen: string[] = [];
  const fetchRegistry = (url: string): Promise<{ status: number; json: () => Promise<unknown> }> => {
    seen.push(url);
    const answer = registry[url];
    return Promise.resolve(
      answer === undefined
        ? { status: 404, json: () => Promise.resolve({}) }
        : { status: answer.status, json: () => Promise.resolve(answer.body) },
    );
  };

  const checked = await checkNpmjs(packageVersionEntries(packages), fetchRegistry);
  assert.deepEqual(
    checked.map((e) => [e.key, e.npmjs]),
    [
      ['./a/pkg', undefined], // Git-only: not asked
      [
        './b/pkg',
        {
          kind: 'published',
          latest: '1.2.3',
          gitHead: 'abc123',
          repository: 'https://github.com/zama-ai/b',
          publishedAt: '2026-01-31T13:15:05.139Z',
        },
      ],
      ['./c/pkg', { kind: 'unpublished', latest: '0.12.0' }],
    ],
  );
  // Scoped names are encoded for the registry path; Git-only payloads never reach it.
  assert.deepEqual(seen, ['https://registry.npmjs.org/%40fhevm%2Fb', 'https://registry.npmjs.org/%40fhevm%2Fc']);

  const unknown = await checkNpmjs([{ key: './x', name: 'nope', version: '1.0.0', channels: ['npm'] }], () =>
    Promise.resolve({ status: 404, json: () => Promise.resolve({}) }),
  );
  assert.deepEqual(unknown[0]?.npmjs, { kind: 'unknown-package' });
  const failing = await checkNpmjs([{ key: './x', name: 'nope', version: '1.0.0', channels: ['npm'] }], () =>
    Promise.reject(new Error('offline')),
  );
  assert.deepEqual(failing[0]?.npmjs, { kind: 'error', detail: 'offline' });

  const lines = formatCheckedPackageVersions(checked).split('\n');
  assert.match(
    lines[0] ?? '',
    /^package\s+name\s+version\s+distribution\s+npmjs\s+published\s+npmjs repository\s+gitHead\s+git$/,
  );
  // Registry says zama-ai/b, the local payload says zama-ai/b-local: flagged.
  assert.match(lines[2] ?? '', /2026-01-31\s+https:\/\/github\.com\/zama-ai\/b \(!= local\)\s+abc123$/);
  assert.equal(checked[1]?.repositoryMismatch, true);
  assert.match(lines[3] ?? '', /NOT published \(latest 0\.12\.0\)/);
});
