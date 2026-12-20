import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';

import {
  expectedVendoredContent,
  validateVendoredMetadata,
  validateVendoredPackage,
  validateVendoredPackages,
  vendoredPackageKeys,
} from '../base/checks/vendored.ts';
import type { NpmManifest } from '../manifest.ts';

test('checks a manifest-selected local vendored copy with its declared rewrite', () => {
  const workspaceRoot = mkdtempSync(join(process.cwd(), '.tmp-check-vendored-origin-'));
  try {
    const sourceDirectory = join(workspaceRoot, 'common-vendored', 'src');
    const destinationDirectory = join(workspaceRoot, 'library', 'pkg', 'vendored');
    mkdirSync(sourceDirectory, { recursive: true });
    mkdirSync(destinationDirectory, { recursive: true });
    mkdirSync(join(workspaceRoot, 'library'), { recursive: true });
    writeFileSync(join(workspaceRoot, 'library', 'package.json'), '{"name":"library-dev","private":true}\n');
    writeFileSync(join(workspaceRoot, 'library', 'pkg', 'package.json'), '{"name":"library"}\n');
    writeFileSync(join(sourceDirectory, 'adapter.ts'), "export { value } from './types.ts';\n");
    writeFileSync(join(destinationDirectory, 'adapter.ts'), "export { value } from 'types-package';\n");

    const manifest = {
      packageJson: { published: { required: ['name', 'version'], excluded: ['private'] } },
      packages: {
        './library': {
          kind: 'dev',
          type: 'esm',
          browser: false,
          name: 'library-dev',
          private: true,
          member: true,
          publishedRelPath: './library/pkg',
        },
        './library/pkg': {
          kind: 'published',
          type: 'esm',
          browser: false,
          name: 'library',
          member: false,
          vendored: [
            {
              relPath: './vendored',
              files: ['adapter.ts'],
              source: './common-vendored/src',
              rewrites: [{ file: 'adapter.ts', from: "'./types.ts'", to: "'types-package'" }],
              reason: 'dev-package',
            },
          ],
        },
      },
    } satisfies NpmManifest;

    const valid = validateVendoredPackage(workspaceRoot, manifest, './library');
    assert.deepEqual(valid.violations, []);
    assert.equal(valid.successes.length, 1);

    writeFileSync(join(destinationDirectory, 'adapter.ts'), 'drift\n');
    const drifted = validateVendoredPackage(workspaceRoot, manifest, './library/pkg');
    assert.equal(drifted.violations.length, 1);
    assert.match(drifted.violations[0]!.message, /differs from/);
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});

test('a renamed local copy is compared against the source file it was renamed from', () => {
  const workspaceRoot = mkdtempSync(join(process.cwd(), '.tmp-check-vendored-origin-renamed-'));
  try {
    const sourceDirectory = join(workspaceRoot, 'common-vendored', 'src');
    const destinationDirectory = join(workspaceRoot, 'gen', 'pkg', 'ts');
    mkdirSync(sourceDirectory, { recursive: true });
    mkdirSync(destinationDirectory, { recursive: true });
    writeFileSync(join(workspaceRoot, 'gen', 'pkg', 'package.json'), '{"name":"gen"}\n');
    writeFileSync(join(sourceDirectory, 'cleartext-config-v14.ts'), 'export const A = 1;\n');
    // The destination holds the stable name; there is no `cleartext-config.ts` in the source at all.
    writeFileSync(join(destinationDirectory, 'cleartext-config.ts'), 'export const A = 1;\n');

    const manifest = {
      packageJson: { published: { required: ['name', 'version'], excluded: ['private'] } },
      packages: {
        './gen/pkg': {
          kind: 'published',
          type: 'esm',
          browser: false,
          name: 'gen',
          member: true,
          vendored: [
            {
              relPath: './ts',
              files: ['cleartext-config.ts'],
              renamed: { 'cleartext-config.ts': 'cleartext-config-v14.ts' },
              source: './common-vendored/src',
              reason: 'dev-package',
            },
          ],
        },
      },
    } satisfies NpmManifest;

    assert.deepEqual(validateVendoredPackage(workspaceRoot, manifest, './gen/pkg').violations, []);

    writeFileSync(join(destinationDirectory, 'cleartext-config.ts'), 'export const A = 2;\n');
    const drifted = validateVendoredPackage(workspaceRoot, manifest, './gen/pkg');
    assert.equal(drifted.violations.length, 1);
    assert.match(drifted.violations[0]!.message, /cleartext-config\.ts: differs from .*cleartext-config-v14\.ts/);
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});

test('requires package.json fhevm.vendoredFrom to match the pinned manifest source', () => {
  const entry = {
    relPath: './src/contracts',
    source: {
      repository: 'https://github.com/example/repository',
      tag: 'v1.2.3',
      commit: '0123456789abcdef0123456789abcdef01234567',
      from: 'contracts',
    },
    reason: 'no-package',
  } as const;
  const valid = {
    repository: entry.source.repository,
    tag: entry.source.tag,
    commit: entry.source.commit,
    from: entry.source.from,
    to: 'src/contracts',
  };

  assert.deepEqual(validateVendoredMetadata({ fhevm: { vendoredFrom: valid } }, [entry]), []);
  assert.deepEqual(validateVendoredMetadata({}, [entry]), [
    'package.json must define fhevm.vendoredFrom for its pinned vendored source',
  ]);
  assert.deepEqual(validateVendoredMetadata({ fhevm: { vendoredFrom: { ...valid, tag: 'v9.9.9' } } }, [entry]), [
    'package.json#fhevm.vendoredFrom differs from npm-manifest.json: tag="v9.9.9" (expected "v1.2.3")',
  ]);
});

test('a pin without tag matches a vendoredFrom without tag, and a tag on one side only is a difference', () => {
  const entry = {
    relPath: './src/contracts',
    source: {
      repository: 'https://github.com/example/repository',
      commit: '0123456789abcdef0123456789abcdef01234567',
      from: 'contracts',
    },
    reason: 'no-package',
  };
  const valid = {
    repository: entry.source.repository,
    commit: entry.source.commit,
    from: entry.source.from,
    to: 'src/contracts',
  };

  assert.deepEqual(
    validateVendoredMetadata({ fhevm: { vendoredFrom: valid } }, [
      entry as unknown as Parameters<typeof validateVendoredMetadata>[1][number],
    ]),
    [],
  );
  assert.deepEqual(
    validateVendoredMetadata({ fhevm: { vendoredFrom: { ...valid, tag: 'v1.2.3' } } }, [
      entry as unknown as Parameters<typeof validateVendoredMetadata>[1][number],
    ]),
    ['package.json#fhevm.vendoredFrom differs from npm-manifest.json: tag="v1.2.3" (expected undefined)'],
  );
});

test('rejects stale fhevm.vendoredFrom metadata for a package with only local vendored sources', () => {
  const localEntry = {
    relPath: './src/vendored',
    source: './common-vendored/src',
    reason: 'dev-package',
  } as const;

  assert.deepEqual(validateVendoredMetadata({}, [localEntry]), []);
  assert.deepEqual(validateVendoredMetadata({ fhevm: { vendoredFrom: {} } }, [localEntry]), [
    'package.json#fhevm.vendoredFrom is declared, but npm-manifest.json has no pinned vendored source',
  ]);
});

test('with no selector, enumerates every package that declares vendored content', () => {
  const manifest = {
    packageJson: { published: { required: ['name', 'version'], excluded: ['private'] } },
    packages: {
      './library': { kind: 'dev', type: 'esm', browser: false, name: 'library-dev', private: true, member: true },
      './library/pkg': {
        kind: 'published',
        type: 'esm',
        browser: false,
        name: 'library',
        member: false,
        vendored: [{ relPath: './vendored', source: './common-vendored/src', reason: 'dev-package' }],
      },
      './plain': { kind: 'published', type: 'esm', browser: false, name: 'plain', member: false },
    },
  } satisfies NpmManifest;

  const workspaceRoot = mkdtempSync(join(process.cwd(), '.tmp-vendored-keys-'));
  try {
    mkdirSync(join(workspaceRoot, 'library', 'pkg'), { recursive: true });
    mkdirSync(join(workspaceRoot, 'plain'), { recursive: true });
    writeFileSync(join(workspaceRoot, 'library', 'package.json'), '{"name":"library-dev","private":true}\n');
    writeFileSync(join(workspaceRoot, 'library', 'pkg', 'package.json'), '{"name":"library"}\n');
    writeFileSync(join(workspaceRoot, 'plain', 'package.json'), '{"name":"plain"}\n');

    // Only the package that declares `vendored` — a package without it is not a silent pass, it is
    // simply not a subject of this check.
    assert.deepEqual(vendoredPackageKeys(workspaceRoot, manifest), ['./library/pkg']);
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});

test('expectedVendoredContent applies declared rewrites and fails loudly when one does not', () => {
  const mapping = {
    to: ['destination'],
    files: ['adapter.ts'],
    rewrites: [{ file: 'adapter.ts', from: "'./types.ts'", to: "'types-package'" }],
  };

  const rewritten = expectedVendoredContent("export { value } from './types.ts';\n", mapping, 'adapter.ts');
  assert.equal(rewritten.error, undefined);
  assert.equal(rewritten.error === undefined ? rewritten.content : '', "export { value } from 'types-package';\n");

  // A rewrite that matches nothing is a hard failure: a renamed import would otherwise leave the
  // destination unrewritten but still compiling.
  const missing = expectedVendoredContent("export { value } from './other.ts';\n", mapping, 'adapter.ts');
  assert.match(missing.error ?? '', /was not found/);

  // A rewrite is scoped to its own file, so another file in the same destination is untouched.
  const other = expectedVendoredContent("export { value } from './types.ts';\n", mapping, 'elsewhere.ts');
  assert.equal(other.error === undefined ? other.content : '', "export { value } from './types.ts';\n");
});

test('a dev selector grades the dev package itself when it pins a tree of its own, and its payload', () => {
  const workspaceRoot = mkdtempSync(join(process.cwd(), '.tmp-check-vendored-origin-dev-'));
  try {
    const sourceDirectory = join(workspaceRoot, 'common-vendored', 'src');
    const payloadDestination = join(workspaceRoot, 'library', 'pkg', 'vendored');
    const devDestination = join(workspaceRoot, 'library', 'internal', 'zama-config');
    mkdirSync(sourceDirectory, { recursive: true });
    mkdirSync(payloadDestination, { recursive: true });
    mkdirSync(devDestination, { recursive: true });
    const pinned = {
      repository: 'https://github.com/example/repository',
      tag: 'v1.2.3',
      commit: '0123456789abcdef0123456789abcdef01234567',
      from: 'library-solidity/config',
    };
    const recorded = { ...pinned, digest: 'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=' };
    writeFileSync(
      join(workspaceRoot, 'library', 'package.json'),
      JSON.stringify({
        name: 'library-dev',
        private: true,
        fhevm: { vendoredFrom: { ...pinned, to: 'internal/zama-config' } },
      }),
    );
    writeFileSync(join(workspaceRoot, 'library', 'pkg', 'package.json'), '{"name":"library"}\n');
    writeFileSync(join(sourceDirectory, 'adapter.ts'), 'export const value = 1;\n');
    writeFileSync(join(payloadDestination, 'adapter.ts'), 'export const value = 1;\n');
    writeFileSync(join(devDestination, 'ZamaConfig.sol'), 'contract ZamaConfig {}\n');

    const manifest = {
      packageJson: { published: { required: ['name', 'version'], excluded: ['private'] } },
      packages: {
        './library': {
          kind: 'dev',
          type: 'esm',
          browser: false,
          name: 'library-dev',
          private: true,
          member: true,
          publishedRelPath: './library/pkg',
          vendored: [
            {
              relPath: './internal/zama-config',
              source: recorded,
              reason: 'source-commit',
            },
          ],
        },
        './library/pkg': {
          kind: 'published',
          type: 'esm',
          browser: false,
          name: 'library',
          member: false,
          vendored: [
            {
              relPath: './vendored',
              files: ['adapter.ts'],
              source: './common-vendored/src',
              reason: 'dev-package',
            },
          ],
        },
      },
    } satisfies NpmManifest;

    const results = validateVendoredPackages(workspaceRoot, manifest, './library');
    assert.deepEqual(
      results.map((result) => result.packageKey),
      ['./library', './library/pkg'],
    );
    // The dev entry records a digest its copy does not have, which is the violation that proves it was graded.
    assert.equal(results[0]!.violations.length, 1);
    assert.match(results[0]!.violations[0]!.message, /but npm-manifest\.json records sha256-A+=/);
    assert.equal(results[0]!.violations[0]!.rule, 'NR-42a');
    assert.deepEqual(results[1]!.violations, []);

    // The published key alone stays a single package, as before.
    assert.equal(validateVendoredPackage(workspaceRoot, manifest, './library/pkg').packageKey, './library/pkg');
    assert.throws(() => validateVendoredPackage(workspaceRoot, manifest, './library'), /denotes 2 packages/);
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});

test('an entry that is neither published nor dev owns its copies, and is graded (VENDD-01)', () => {
  const workspaceRoot = mkdtempSync(join(process.cwd(), '.tmp-check-vendored-origin-helper-'));
  try {
    const sourceDirectory = join(workspaceRoot, 'common-vendored', 'src');
    const destination = join(workspaceRoot, 'helper', 'vendored');
    mkdirSync(sourceDirectory, { recursive: true });
    mkdirSync(destination, { recursive: true });
    writeFileSync(join(workspaceRoot, 'helper', 'package.json'), '{"name":"helper","private":true}\n');
    writeFileSync(join(sourceDirectory, 'adapter.ts'), 'export const value = 1;\n');
    writeFileSync(join(destination, 'adapter.ts'), 'export const value = 2;\n');

    const manifest = {
      packageJson: { published: { required: ['name', 'version'], excluded: ['private'] } },
      packages: {
        './helper': {
          kind: 'shared-helper',
          type: 'esm',
          browser: false,
          name: 'helper',
          private: true,
          member: true,
          vendored: [
            {
              relPath: './vendored',
              files: ['adapter.ts'],
              source: './common-vendored/src',
              reason: 'dev-package',
            },
          ],
        },
      },
    } satisfies NpmManifest;

    const result = validateVendoredPackage(workspaceRoot, manifest, './helper');
    assert.equal(result.packageKey, './helper');
    assert.equal(result.violations.length, 1);
    assert.match(result.violations[0]!.message, /differs from \.\/common-vendored\/src\/adapter\.ts/);
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});

test('each finding of check vendored-origin carries the sub-rule it breaks (VENDR-01, VENDR-02)', () => {
  const workspaceRoot = mkdtempSync(join(process.cwd(), '.tmp-check-vendored-origin-subrules-'));
  try {
    const source = join(workspaceRoot, 'common-vendored', 'src');
    mkdirSync(source, { recursive: true });
    writeFileSync(join(source, 'a.ts'), 'export const a = 1;\n');
    writeFileSync(join(source, 'b.ts'), 'export const b = 1;\n');
    const copy = (relPath: string, files: Record<string, string>): void => {
      mkdirSync(join(workspaceRoot, 'lib', relPath), { recursive: true });
      for (const [file, content] of Object.entries(files))
        writeFileSync(join(workspaceRoot, 'lib', relPath, file), content);
    };
    copy('drift', { 'a.ts': 'drift\n' });
    copy('missing', {});
    copy('notFound', { 'a.ts': 'export const a = 1;\n' });
    copy('leftBehind', { 'b.ts': 'export const bb = 1;\n' });
    copy('pinned', { 'X.sol': 'contract X {}\n' });
    writeFileSync(join(workspaceRoot, 'lib', 'package.json'), '{"name":"lib"}\n');

    const local = (relPath: string, extra: Record<string, unknown> = {}) => ({
      relPath: `./${relPath}`,
      source: './common-vendored/src',
      files: ['a.ts'],
      reason: 'dev-package',
      ...extra,
    });
    const manifest = {
      packageJson: { published: { required: ['name'], excluded: ['private'] } },
      packages: {
        './lib': {
          kind: 'shared-helper',
          type: 'esm',
          browser: false,
          name: 'lib',
          member: true,
          vendored: [
            local('drift'),
            local('missing'),
            local('notFound', { rewrites: [{ file: 'a.ts', from: 'absent', to: 'x' }] }),
            local('leftBehind', { files: ['b.ts'], rewrites: [{ file: 'b.ts', from: 'b', to: 'bb' }] }),
            local('noFiles', { files: undefined }),
            local('noSource', { source: './nowhere' }),
            {
              relPath: './pinned',
              source: {
                repository: 'https://github.com/example/repository',
                tag: 'v1',
                commit: '0123456789abcdef0123456789abcdef01234567',
                from: 'contracts',
                digest: 'sha256-recorded',
              },
              reason: 'source-commit',
            },
            {
              relPath: './gone',
              source: {
                repository: 'https://github.com/example/repository',
                tag: 'v1',
                commit: '0123456789abcdef0123456789abcdef01234567',
                from: 'contracts',
                digest: 'sha256-recorded',
              },
              reason: 'source-commit',
            },
          ],
        },
      },
    } as unknown as NpmManifest;

    const found = validateVendoredPackage(workspaceRoot, manifest, './lib').violations.map(
      (violation) => `${violation.subRule ?? 'none'} ${violation.message}`,
    );
    const expected: Record<string, string> = {
      'drift/': 'VENDR-02.1',
      'missing/': 'VENDR-02.1',
      'notFound/': 'VENDR-02.1',
      'leftBehind/': 'VENDR-01.1',
      './noFiles': 'VENDR-01.1',
      './noSource': 'VENDR-02.1',
      './pinned': 'VENDR-02.2',
      './gone': 'VENDR-02.2',
      vendoredFrom: 'VENDR-01.4',
    };
    for (const [marker, subRule] of Object.entries(expected)) {
      assert.ok(
        found.some((line) => line.includes(marker) && line.startsWith(`${subRule} `)),
        `${marker} under ${subRule}: ${JSON.stringify(found, undefined, 2)}`,
      );
    }
    assert.ok(
      found.every((line) => !line.startsWith('none ')),
      JSON.stringify(found, undefined, 2),
    );
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});

test('at least one CI workflow installs Foundry and runs check --rule VENDR-03 (VENDI-25)', () => {
  const repoRoot = resolve(import.meta.dirname, '..', '..', '..');
  const workflowsDir = join(repoRoot, '.github', 'workflows');
  const manifestPath = join(repoRoot, 'npm-manifest.json');
  if (!existsSync(workflowsDir) || !existsSync(manifestPath)) return;

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    packages?: Record<string, { vendored?: ReadonlyArray<{ source?: { repository?: string } }> }>;
  };
  const hasPinnedCopy = Object.values(manifest.packages ?? {}).some((entry) =>
    (entry.vendored ?? []).some((copy) => typeof copy.source?.repository === 'string'),
  );
  if (!hasPinnedCopy) return;

  const workflowFiles = readdirSync(workflowsDir).filter((file) => file.endsWith('.yml') || file.endsWith('.yaml'));
  const matching = workflowFiles.filter((file) => {
    const content = readFileSync(join(workflowsDir, file), 'utf8');
    return content.includes('foundry-rs/foundry-toolchain') && /check\s+--rule\s+VENDR-03\b/.test(content);
  });

  assert.ok(
    matching.length > 0,
    'expected at least one workflow in .github/workflows/ with foundry-toolchain to run check --rule VENDR-03 (VENDI-25)',
  );
});
