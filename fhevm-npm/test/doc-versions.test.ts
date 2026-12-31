import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { syncDocVersions } from '../base/doc-versions.ts';

const PRODUCT = 'foundry/forge-fhevm-std';

/**
 * A workspace with one product at `version`, and its pages.
 */
function _workspace(version: string, pages: Readonly<Record<string, string>>, solidity = '^0.13.4'): string {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-doc-versions-'));
  const write = (path: string, text: string): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  write(
    `${PRODUCT}/pkg/package.json`,
    JSON.stringify({
      name: '@fhevm/forge',
      version,
    }),
  );
  write(
    `${PRODUCT}/package.json`,
    JSON.stringify({
      name: 'dev',
      devDependencies: {
        '@fhevm/solidity': solidity,
        'encrypted-types': '^0.0.4',
      },
    }),
  );
  write(
    `${PRODUCT}/foundry.toml`,
    '[profile.default]\nsrc = "src"\nsolc_version = "0.8.24"\n\n[dependencies]\nforge-std = "1.11.0"\n',
  );
  write(
    'scripts/forge-consumer-test.sh',
    'encrypted_types_ref() {\n  case "$1" in\n    0.0.4) echo v0.4.0 ;;\n    *) return 1 ;;\n  esac\n}\n',
  );
  for (const [page, text] of Object.entries(pages)) write(`${PRODUCT}/docs/${page}`, text);
  return root;
}

const PAGE = [
  '# Installation',
  '',
  '1. Install:',
  '',
  '   <!-- generated: forge install fhevm-forge=zama-ai/fhevm-forge@v{{version}} -->',
  '',
  '   ```sh',
  '   forge install fhevm-forge=zama-ai/fhevm-forge@v0.13.1',
  '   ```',
  '',
  '<!-- generated: npm install @fhevm/forge@{{version}} -->',
  '',
  '```sh',
  'npm install @fhevm/forge@0.13.1',
  '```',
  '',
].join('\n');

test('sync doc-versions writes each generated block from its template, at its indentation', () => {
  const root = _workspace('0.14.0', {
    'installation.md': PAGE,
    'skills/x/SKILL.md': '<!-- generated: {{version}} -->',
  });
  try {
    const result = syncDocVersions({
      workspaceRoot: root,
      check: false,
    });
    assert.deepEqual(result.violations, []);
    assert.deepEqual(result.changed, [`${PRODUCT}/docs/installation.md`]);
    const text = readFileSync(join(root, PRODUCT, 'docs', 'installation.md'), 'utf8');
    assert.match(text, /\n {3}```sh\n {3}forge install fhevm-forge=zama-ai\/fhevm-forge@v0\.14\.0\n {3}```\n/);
    assert.match(text, /\n```sh\nnpm install @fhevm\/forge@0\.14\.0\n```\n/);
    assert.equal(
      syncDocVersions({
        workspaceRoot: root,
        check: true,
      }).violations.length,
      0,
    );
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

test('sync doc-versions --check fails on a block that differs from its template, and writes nothing', () => {
  const root = _workspace('0.14.0', { 'installation.md': PAGE });
  try {
    const result = syncDocVersions({
      workspaceRoot: root,
      check: true,
    });
    assert.deepEqual(result.violations, [
      `${PRODUCT}/docs/installation.md:5: the block differs from its template: run 'fhevm-npm sync doc-versions'`,
      `${PRODUCT}/docs/installation.md:11: the block differs from its template: run 'fhevm-npm sync doc-versions'`,
    ]);
    assert.equal(readFileSync(join(root, PRODUCT, 'docs', 'installation.md'), 'utf8'), PAGE);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

test('sync doc-versions refuses an unknown variable, and a marker with no code block after it', () => {
  const root = _workspace('0.14.0', {
    'a.md': '<!-- generated: npm install x@{{hardhat}} -->\n\n```sh\nnpm install x@1\n```\n',
    'b.md': '<!-- generated: npm install @fhevm/forge@{{version}} -->\n\nSome text.\n',
  });
  try {
    assert.deepEqual(
      syncDocVersions({
        workspaceRoot: root,
        check: true,
      }).violations,
      [
        `${PRODUCT}/docs/a.md:1: unknown variable {{hardhat}}: the variables are {{version}}, {{solidity}}, {{encryptedTypes}}, {{encryptedTypesTag}}, {{forgeStd}}, {{solc}}`,
        `${PRODUCT}/docs/b.md:1: no code block follows the marker`,
      ],
    );
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

test('sync doc-versions: {{solidity}} is the floor of the @fhevm/solidity range of the package.json of the product', () => {
  const root = _workspace(
    '0.14.0',
    { 'install.md': '<!-- generated: forge soldeer install @fhevm-solidity~{{solidity}} -->\n\n```sh\nx\n```\n' },
    '~0.13.4',
  );
  try {
    assert.deepEqual(
      syncDocVersions({
        workspaceRoot: root,
        check: false,
      }).violations,
      [],
    );
    assert.match(
      readFileSync(join(root, PRODUCT, 'docs', 'install.md'), 'utf8'),
      /```sh\nforge soldeer install @fhevm-solidity~0\.13\.4\n```/,
    );
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

test('sync doc-versions: a template spans several lines, at the indentation of its marker', () => {
  const page = [
    '1. Write `remappings.txt`:',
    '',
    '   <!-- generated:',
    '   forge-std/=lib/forge-std/src/',
    '   @fhevm/solidity/=dependencies/@fhevm-solidity-{{solidity}}/',
    '   -->',
    '',
    '   ```text',
    '   old',
    '   ```',
    '',
  ].join('\n');
  const root = _workspace('0.14.0', { 'quickstart.md': page });
  try {
    assert.deepEqual(
      syncDocVersions({
        workspaceRoot: root,
        check: true,
      }).violations,
      [`${PRODUCT}/docs/quickstart.md:3: the block differs from its template: run 'fhevm-npm sync doc-versions'`],
    );
    syncDocVersions({
      workspaceRoot: root,
      check: false,
    });
    assert.match(
      readFileSync(join(root, PRODUCT, 'docs', 'quickstart.md'), 'utf8'),
      / {3}```text\n {3}forge-std\/=lib\/forge-std\/src\/\n {3}@fhevm\/solidity\/=dependencies\/@fhevm-solidity-0\.13\.4\/\n {3}```\n/,
    );
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

test('sync doc-versions: forge-std from foundry.toml, encrypted-types from package.json, and its git tag', () => {
  const page = [
    '<!-- generated:',
    'forge install foundry-rs/forge-std@v{{forgeStd}}',
    'forge install confidential-token-association/encrypted-types@{{encryptedTypesTag}}',
    'npm install encrypted-types@^{{encryptedTypes}}',
    '-->',
    '',
    '```sh',
    'x',
    '```',
    '',
  ].join('\n');
  const root = _workspace('0.14.0', { 'install.md': page });
  try {
    assert.deepEqual(
      syncDocVersions({
        workspaceRoot: root,
        check: false,
      }).violations,
      [],
    );
    assert.match(
      readFileSync(join(root, PRODUCT, 'docs', 'install.md'), 'utf8'),
      /```sh\nforge install foundry-rs\/forge-std@v1\.11\.0\nforge install confidential-token-association\/encrypted-types@v0\.4\.0\nnpm install encrypted-types@\^0\.0\.4\n```/,
    );
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

test('sync doc-versions: {{solc}} is the solc_version of the foundry.toml of the product', () => {
  const page = '<!-- generated:\n[profile.default]\nsolc_version = "{{solc}}"\n-->\n\n```toml\nx\n```\n';
  const root = _workspace('0.14.0', { 'install.md': page });
  try {
    assert.deepEqual(
      syncDocVersions({
        workspaceRoot: root,
        check: false,
      }).violations,
      [],
    );
    assert.match(
      readFileSync(join(root, PRODUCT, 'docs', 'install.md'), 'utf8'),
      /```toml\n\[profile\.default\]\nsolc_version = "0\.8\.24"\n```/,
    );
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

test('sync doc-versions covers the README that the product publishes, which npm shows', () => {
  const root = _workspace('0.14.0', {});
  const readme = join(root, PRODUCT, 'pkg', 'README.md');
  writeFileSync(readme, PAGE);
  try {
    const stale = syncDocVersions({
      workspaceRoot: root,
      check: true,
    });
    assert.deepEqual(stale.changed, [`${PRODUCT}/pkg/README.md`]);
    assert.equal(stale.violations.length, 2);
    assert.equal(readFileSync(readme, 'utf8'), PAGE);
    assert.deepEqual(
      syncDocVersions({
        workspaceRoot: root,
        check: false,
      }).violations,
      [],
    );
    assert.match(readFileSync(readme, 'utf8'), /\nnpm install @fhevm\/forge@0\.14\.0\n/);
    assert.deepEqual(
      syncDocVersions({
        workspaceRoot: root,
        check: true,
      }).violations,
      [],
    );
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});
