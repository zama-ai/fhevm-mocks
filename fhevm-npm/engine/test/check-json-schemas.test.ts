import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { generationFamilies, liveGenerationNames } from '../base/checks/generations.ts';
import { checkJsonSchemas } from '../commands/check-json-schemas.ts';
import { loadNpmManifest } from '../manifest.ts';

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..', '..');
const MANIFEST = loadNpmManifest(join(SOURCE_WORKSPACE, 'npm-manifest.json'));
const ROOT_JSON_FILES = [
  'npm-manifest.json',
  'versions.json',
  'cleartext-config.json',
  'fhevm-chains.config.json',
  'fhevm-network-groups.config.json',
  'fhetest-deployments.json',
  'test-ports.config.json',
] as const;
// Derived from npm-manifest.json#generations, never spelled out: a rotation retires a generation
// directory, and a literal generation name here turns that into an ENOENT in a test that is about schemas.
const EXPORT_MANIFESTS = generationFamilies(MANIFEST).flatMap((family) =>
  liveGenerationNames(family).map((name) => join(family.family, name, 'export.manifest.json')),
);

function makeWorkspace(): string {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-json-schemas-'));
  for (const file of ROOT_JSON_FILES) cpSync(join(SOURCE_WORKSPACE, file), join(workspace, file));
  cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'schemas'), join(workspace, 'fhevm-npm', 'schemas'), {
    recursive: true,
  });
  cpSync(
    join(SOURCE_WORKSPACE, 'repo-plugins', 'fhevm-mocks', 'schemas'),
    join(workspace, 'repo-plugins', 'fhevm-mocks', 'schemas'),
    { recursive: true },
  );
  cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'engine', 'cel'), join(workspace, 'fhevm-npm', 'engine', 'cel'), {
    recursive: true,
  });
  for (const file of EXPORT_MANIFESTS) {
    mkdirSync(dirname(join(workspace, file)), { recursive: true });
    cpSync(join(SOURCE_WORKSPACE, file), join(workspace, file));
  }
  return workspace;
}

function report(workspaceRoot: string) {
  return checkJsonSchemas({ workspaceRoot, manifest: MANIFEST });
}

test('a CEL rule with a field its schema does not know is reported', () => {
  const workspace = makeWorkspace();
  try {
    const file = join(workspace, 'fhevm-npm', 'engine', 'cel', 'npm-manifest.rules.json');
    const rules = JSON.parse(readFileSync(file, 'utf8')) as { rules: Record<string, unknown>[] };
    rules.rules[0]!.severity = 'high';
    writeFileSync(file, JSON.stringify(rules));

    const result = report(workspace);
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0]?.packageKey, './fhevm-npm/engine/cel/npm-manifest.rules.json');
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('validates every real central schema and JSON configuration file', () => {
  const workspace = makeWorkspace();
  try {
    const result = report(workspace);
    assert.deepEqual(result.violations, []);
    assert.equal(result.checkedPackageKeys.length, 19);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('reports the JSON file and precise instance path for a schema violation', () => {
  const workspace = makeWorkspace();
  try {
    const path = join(workspace, 'fhevm-network-groups.config.json');
    const config = JSON.parse(readFileSync(path, 'utf8')) as {
      groups: { devnet: { relayerUrl: string } };
    };
    config.groups.devnet.relayerUrl = 'not-a-url';
    writeFileSync(path, JSON.stringify(config));

    assert.ok(
      report(workspace).violations.some(
        (violation) =>
          violation.rule === 'NR-74' &&
          violation.packageKey === './fhevm-network-groups.config.json' &&
          violation.message.includes('/groups/devnet/relayerUrl'),
      ),
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('requires local schema references and rejects orphan schemas', () => {
  const workspace = makeWorkspace();
  try {
    const path = join(workspace, 'cleartext-config.json');
    const config = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    delete config.$schema;
    writeFileSync(path, JSON.stringify(config));

    const violations = report(workspace).violations;
    assert.ok(
      violations.some(
        (violation) => violation.rule === 'json-schema-reference' && violation.packageKey === './cleartext-config.json',
      ),
    );
    assert.ok(
      violations.some(
        (violation) =>
          violation.rule === 'json-schema-coverage' &&
          violation.packageKey === './repo-plugins/fhevm-mocks/schemas/cleartext-config.schema.json',
      ),
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('validates every discovered export manifest', () => {
  const workspace = makeWorkspace();
  try {
    const relPath = join('host-contracts-cleartext', 'v13', 'export.manifest.json');
    const path = join(workspace, relPath);
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    manifest.packageSpecifier = 42;
    writeFileSync(path, JSON.stringify(manifest));

    assert.ok(
      report(workspace).violations.some(
        (violation) =>
          violation.rule === 'NR-74' &&
          violation.packageKey === `./${relPath}` &&
          violation.message.includes('/packageSpecifier'),
      ),
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('rejects a malformed schema document', () => {
  const workspace = makeWorkspace();
  try {
    const path = join(workspace, 'fhevm-npm', 'schemas', 'fhevm-chains.config.schema.json');
    const schema = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    schema.unknownSchemaKeyword = true;
    writeFileSync(path, JSON.stringify(schema));

    assert.ok(
      report(workspace).violations.some(
        (violation) =>
          violation.rule === 'json-schema-document' &&
          violation.packageKey === './fhevm-npm/schemas/fhevm-chains.config.schema.json' &&
          violation.message.includes('unknown keyword'),
      ),
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('a pinned copy without a digest is rejected by the schema (VENDR-01.3)', () => {
  const workspace = makeWorkspace();
  try {
    const path = join(workspace, 'npm-manifest.json');
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as {
      packages: Record<string, { vendored?: { source: unknown }[] }>;
    };
    const pinned = Object.values(manifest.packages)
      .flatMap((entry) => entry.vendored ?? [])
      .find((copy) => typeof copy.source === 'object');
    assert.ok(pinned, 'the real manifest holds a pinned copy');
    delete (pinned.source as Record<string, unknown>).digest;
    writeFileSync(path, JSON.stringify(manifest));

    assert.ok(
      report(workspace).violations.some(
        (violation) =>
          violation.packageKey === './npm-manifest.json' &&
          violation.message.endsWith("missing required property 'digest'"),
      ),
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('a pinned or deployed repository off github.com is rejected by the schema (VENDI-12)', () => {
  for (const field of ['source', 'deployed'] as const) {
    const workspace = makeWorkspace();
    try {
      const path = join(workspace, 'npm-manifest.json');
      const manifest = JSON.parse(readFileSync(path, 'utf8')) as {
        packages: Record<string, { vendored?: Record<string, unknown>[] }>;
      };
      const tree = Object.values(manifest.packages)
        .flatMap((entry) => entry.vendored ?? [])
        .map((copy) => copy[field])
        .find((value) => typeof value === 'object' && value !== null) as Record<string, unknown> | undefined;
      assert.ok(tree, `the real manifest holds a pinned copy with a ${field}`);
      tree.repository = 'https://gitlab.com/zama-ai/fhevm';
      writeFileSync(path, JSON.stringify(manifest));

      assert.ok(
        report(workspace).violations.some(
          (violation) => violation.packageKey === './npm-manifest.json' && violation.message.includes('repository'),
        ),
        `a ${field} on gitlab.com is reported`,
      );
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  }
});

/** The first local and the first pinned copy of the real manifest, in a copy of the workspace. */
function mutateCopies(
  workspace: string,
  change: (copies: { readonly local: Record<string, unknown>; readonly pinned: Record<string, unknown> }) => void,
): void {
  const path = join(workspace, 'npm-manifest.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as {
    packages: Record<string, { vendored?: Record<string, unknown>[] }>;
  };
  const copies = Object.values(manifest.packages).flatMap((entry) => entry.vendored ?? []);
  const local = copies.find((copy) => typeof copy.source === 'string');
  const pinned = copies.find((copy) => typeof copy.source === 'object');
  assert.ok(local && pinned, 'the real manifest holds a local and a pinned copy');
  change({ local, pinned });
  writeFileSync(path, JSON.stringify(manifest));
}

for (const { name, change } of [
  {
    name: 'a pinned copy that lists files',
    change: ({ pinned }: { readonly pinned: Record<string, unknown> }) => {
      pinned.files = ['ZamaConfig.sol'];
    },
  },
  {
    name: 'a pinned copy that lists rewrites',
    change: ({ pinned }: { readonly pinned: Record<string, unknown> }) => {
      pinned.files = undefined;
      pinned.rewrites = [{ file: 'ZamaConfig.sol', from: 'a', to: 'b' }];
    },
  },
  {
    name: 'a local copy without files',
    change: ({ local }: { readonly local: Record<string, unknown> }) => {
      delete local.files;
      delete local.renamed;
      delete local.rewrites;
    },
  },
]) {
  test(`the schema rejects ${name} (VENDR-01.1)`, () => {
    const workspace = makeWorkspace();
    try {
      mutateCopies(workspace, change);
      assert.ok(
        report(workspace).violations.some(
          (violation) => violation.packageKey === './npm-manifest.json' && violation.message.includes('/vendored/'),
        ),
      );
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });
}

test('a central version with a leading zero in a prerelease identifier is rejected by the schema (VERSR-01.1)', () => {
  const workspace = makeWorkspace();
  try {
    const file = join(workspace, 'versions.json');
    const real = JSON.parse(readFileSync(file, 'utf8')) as { packages: Record<string, string> };
    const [key] = Object.keys(real.packages);
    if (key === undefined) throw new Error('versions.json lists no package');
    real.packages[key] = '0.14.2-01';
    writeFileSync(file, JSON.stringify(real));

    const result = report(workspace);
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0]?.packageKey, './versions.json');
    assert.match(result.violations[0]?.message ?? '', /packages/);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});
