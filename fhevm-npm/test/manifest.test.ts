import assert from 'node:assert/strict';
import test from 'node:test';
import { ManifestValidationError, parseNpmManifest, registeredConsumerKeys, registeredConsumers } from '../manifest.ts';

test('parses the manifest-local package invariants', () => {
  const manifest = parseNpmManifest({
    $schema: './fhevm-npm/schemas/npm-manifest.schema.json',
    foundry: { version: '1.5.1-stable' },
    packageJson: {
      published: {
        required: ['name', 'version', 'description', 'license'],
        excluded: ['private'],
      },
    },
    packages: {
      '.': {
        kind: 'workspace-root',
        type: 'esm',
        browser: false,
        name: 'workspace',
        private: true,
        member: false,
      },
      './feature': {
        kind: 'dev',
        type: 'esm',
        browser: false,
        name: '@scope/feature-dev',
        private: true,
        member: true,
        publishedRelPath: './feature/pkg',
      },
      './feature/pkg': {
        kind: 'published',
        type: 'dual',
        browser: false,
        name: '@scope/feature',
        member: true,
        consumerTests: {
          cjs: ['./consumer/cjs'],
          esm: ['./consumer/esm'],
        },
        mirror: { repository: 'https://github.com/example/feature' },
      },
      './consumer/cjs': {
        kind: 'standalone',
        type: 'cjs',
        browser: false,
        name: 'consumer-cjs',
        member: false,
      },
      './consumer/esm': {
        kind: 'standalone',
        type: 'esm',
        browser: false,
        name: 'consumer-esm',
        member: false,
      },
    },
  });

  assert.equal(manifest.packages['./feature/pkg']?.mirror?.repository, 'https://github.com/example/feature');
  assert.deepEqual(manifest.packages['./feature/pkg'].consumerTests, {
    cjs: ['./consumer/cjs'],
    esm: ['./consumer/esm'],
  });
  assert.equal(manifest.foundry?.version, '1.5.1-stable');
  assert.deepEqual(manifest.packageJson.published, {
    required: ['name', 'version', 'description', 'license'],
    excluded: ['private'],
  });
});

test('rejects a consumerTests path that is absent or has the wrong module format', () => {
  assert.throws(
    () =>
      parseNpmManifest({
        packageJson: {
          published: {
            required: ['name', 'version'],
            excluded: ['private'],
          },
        },
        packages: {
          '.': {
            kind: 'workspace-root',
            type: 'esm',
            browser: false,
            name: 'workspace',
            private: true,
            member: false,
          },
          './feature/pkg': {
            kind: 'published',
            type: 'dual',
            browser: false,
            name: '@scope/feature',
            member: true,
            consumerTests: {
              cjs: ['./esm-only'],
              esm: ['./missing'],
            },
          },
          './esm-only': {
            kind: 'standalone',
            type: 'esm',
            browser: false,
            name: 'esm-only',
            member: false,
          },
        },
      }),
    ManifestValidationError,
  );
});

function _consumerManifest(consumerTests: unknown): Record<string, unknown> {
  return {
    packageJson: {
      published: {
        required: ['name', 'version'],
        excluded: ['private'],
      },
    },
    packages: {
      '.': {
        kind: 'workspace-root',
        type: 'esm',
        browser: false,
        name: 'workspace',
        private: true,
        member: false,
      },
      './feature/pkg': {
        kind: 'published',
        type: 'dual',
        browser: false,
        name: '@scope/feature',
        member: true,
        consumerTests,
      },
      './consumer/cjs': {
        kind: 'standalone',
        type: 'cjs',
        browser: false,
        name: 'consumer-cjs',
        member: false,
      },
      './consumer/esm': {
        kind: 'standalone',
        type: 'esm',
        browser: false,
        name: 'consumer-esm',
        member: false,
      },
      './template/pkg': {
        kind: 'internal-consumer',
        type: 'esm',
        browser: false,
        name: 'template-dev',
        private: true,
        member: true,
      },
    },
  };
}

test('registers several consumers per module format and reads them through one accessor', () => {
  const manifest = parseNpmManifest(
    _consumerManifest({
      cjs: ['./consumer/cjs'],
      esm: ['./consumer/esm', './template/pkg'],
    }),
  );
  const entry = manifest.packages['./feature/pkg'];
  assert.ok(entry !== undefined);

  assert.deepEqual(registeredConsumerKeys(entry, 'cjs'), ['./consumer/cjs']);
  assert.deepEqual(registeredConsumerKeys(entry, 'esm'), ['./consumer/esm', './template/pkg']);
  assert.deepEqual(registeredConsumers(entry), [
    {
      moduleKind: 'cjs',
      consumerKey: './consumer/cjs',
    },
    {
      moduleKind: 'esm',
      consumerKey: './consumer/esm',
    },
    {
      moduleKind: 'esm',
      consumerKey: './template/pkg',
    },
  ]);

  const unregistered = manifest.packages['./consumer/cjs'];
  assert.ok(unregistered !== undefined);
  assert.deepEqual(registeredConsumerKeys(unregistered, 'cjs'), []);
  assert.deepEqual(registeredConsumers(unregistered), []);
});

test('rejects an empty consumer registration array', () => {
  assert.throws(
    () =>
      parseNpmManifest(
        _consumerManifest({
          cjs: ['./consumer/cjs'],
          esm: [],
        }),
      ),
    ManifestValidationError,
  );
});

test('rejects the retired single-string spelling of a consumer registration', () => {
  assert.throws(() => parseNpmManifest(_consumerManifest({ cjs: './consumer/cjs' })), ManifestValidationError);
});

test('rejects a consumer registered twice for the same format', () => {
  assert.throws(
    () => parseNpmManifest(_consumerManifest({ esm: ['./consumer/esm', './consumer/esm'] })),
    ManifestValidationError,
  );
});

test('validates every element of a consumer registration array', () => {
  assert.throws(
    () => parseNpmManifest(_consumerManifest({ esm: ['./consumer/esm', './missing'] })),
    (error: unknown) => {
      assert.ok(error instanceof ManifestValidationError);
      assert.match(error.message, /'\.\/missing' is not a manifest package/);
      return true;
    },
  );
  assert.throws(
    () => parseNpmManifest(_consumerManifest({ cjs: ['./consumer/cjs', './consumer/esm'] })),
    (error: unknown) => {
      assert.ok(error instanceof ManifestValidationError);
      assert.match(error.message, /'\.\/consumer\/esm' does not support CJS/);
      return true;
    },
  );
});

test("rejects a published manifest entry containing 'private', including false", () => {
  assert.throws(
    () =>
      parseNpmManifest({
        packageJson: {
          published: {
            required: ['name', 'version'],
            excluded: ['private'],
          },
        },
        packages: {
          '.': {
            kind: 'workspace-root',
            type: 'esm',
            browser: false,
            name: 'workspace',
            private: true,
            member: false,
          },
          './feature/pkg': {
            kind: 'published',
            type: 'esm',
            browser: false,
            name: '@scope/feature',
            private: false,
            member: true,
          },
        },
      }),
    ManifestValidationError,
  );
});

test('rejects a non-exact Foundry version', () => {
  assert.throws(
    () =>
      parseNpmManifest({
        foundry: { version: '^1.5.1' },
        packageJson: {
          published: {
            required: ['name', 'version'],
            excluded: ['private'],
          },
        },
        packages: {
          '.': {
            kind: 'workspace-root',
            type: 'esm',
            browser: false,
            name: 'workspace',
            private: true,
            member: false,
          },
        },
      }),
    ManifestValidationError,
  );
});

test('rejects a private package name without the -dev suffix', () => {
  assert.throws(
    () =>
      parseNpmManifest({
        packageJson: {
          published: {
            required: ['name', 'version'],
            excluded: ['private'],
          },
        },
        packages: {
          '.': {
            kind: 'workspace-root',
            type: 'esm',
            browser: false,
            name: 'workspace',
            private: true,
            member: false,
          },
          './feature': {
            kind: 'shared-helper',
            type: 'esm',
            browser: false,
            name: '@scope/feature',
            private: true,
            member: true,
          },
        },
      }),
    ManifestValidationError,
  );
});

test('rejects traversal in package keys', () => {
  assert.throws(
    () =>
      parseNpmManifest({
        packageJson: {
          published: {
            required: ['name', 'version'],
            excluded: ['private'],
          },
        },
        packages: {
          '.': {
            kind: 'workspace-root',
            type: 'esm',
            browser: false,
            name: 'workspace',
            private: true,
            member: false,
          },
          './../outside': {
            kind: 'standalone',
            type: 'esm',
            browser: false,
            name: 'outside',
            member: false,
          },
        },
      }),
    ManifestValidationError,
  );
});

test('accepts a non-. workspace-root (an installation-root cluster) and its memberOf members', () => {
  const manifest = parseNpmManifest({
    packageJson: {
      published: {
        required: ['name'],
        excluded: ['private'],
      },
    },
    packages: {
      '.': {
        kind: 'workspace-root',
        type: 'esm',
        browser: false,
        name: 'workspace',
        private: true,
        member: false,
      },
      './hardhat/v2': {
        kind: 'workspace-root',
        type: 'esm',
        browser: false,
        name: '@scope/hh-v2-cluster',
        private: true,
        member: false,
      },
      './hardhat/v2/plugin/pkg': {
        kind: 'published',
        type: 'esm',
        browser: false,
        name: '@scope/plugin',
        member: true,
        memberOf: './hardhat/v2',
      },
    },
  });
  assert.equal(manifest.packages['./hardhat/v2/plugin/pkg']?.memberOf, './hardhat/v2');
});

const generationRoot = {
  kind: 'workspace-root',
  type: 'esm',
  browser: false,
  name: 'workspace',
  private: true,
  member: false,
} as const;

function _generationDev(gen: string): Readonly<Record<string, unknown>> {
  return {
    kind: 'dev',
    type: 'esm',
    browser: false,
    name: `@scope/family-${gen}-dev`,
    private: true,
    member: true,
    publishedRelPath: `./family/${gen}/pkg`,
  } as const;
}

test('accepts a generations block naming <vN> and <vN-1> dev packages of one family', () => {
  const manifest = parseNpmManifest({
    generations: {
      family: {
        current: './family/v13',
        previous: './family/v12',
      },
    },
    packageJson: {
      published: {
        required: ['name'],
        excluded: ['private'],
      },
    },
    packages: {
      '.': generationRoot,
      './family/v12': _generationDev('v12'),
      './family/v13': _generationDev('v13'),
    },
  });
  assert.deepEqual(manifest.generations, {
    family: {
      current: './family/v13',
      previous: './family/v12',
    },
  });

  const single = parseNpmManifest({
    generations: { family: { current: './family/v13' } },
    packageJson: {
      published: {
        required: ['name'],
        excluded: ['private'],
      },
    },
    packages: {
      '.': generationRoot,
      './family/v13': _generationDev('v13'),
    },
  });
  assert.equal(single.generations?.family?.previous, undefined);
});

test('rejects a generations block that does not name two distinct dev packages of the family', () => {
  const base = {
    packageJson: {
      published: {
        required: ['name'],
        excluded: ['private'],
      },
    },
    packages: {
      '.': generationRoot,
      './family/v12': _generationDev('v12'),
      './family/v13': _generationDev('v13'),
      './family/v13/pkg': {
        kind: 'published',
        type: 'esm',
        browser: false,
        name: '@scope/family',
        member: true,
      },
      './elsewhere': _generationDev('v13'),
    },
  };
  const cases: ReadonlyArray<[Record<string, unknown>, RegExp]> = [
    [{}, /at least one package family/],
    [{ family: {} }, /current/],
    [{ family: { current: './family/v14' } }, /not a manifest package/],
    [{ family: { current: './family/v13/pkg' } }, /not a dev package/],
    [{ family: { current: './elsewhere' } }, /does not live under \.\/family\//],
    [
      {
        family: {
          current: './family/v13',
          previous: './family/v13',
        },
      },
      /must differ/,
    ],
    [
      {
        family: {
          current: './family/v13',
          previous: './family/v12',
          next: './family/v14',
        },
      },
      /next/,
    ],
  ];
  for (const [generations, message] of cases) {
    assert.throws(
      () =>
        parseNpmManifest({
          ...base,
          generations,
        }),
      message,
    );
  }
});

test('rejects bad memberOf declarations', () => {
  const base = {
    packageJson: {
      published: {
        required: ['name'],
        excluded: ['private'],
      },
    },
  };
  const root = {
    kind: 'workspace-root',
    type: 'esm',
    browser: false,
    name: 'w',
    private: true,
    member: false,
  };
  const cases: ReadonlyArray<[Record<string, unknown>, RegExp]> = [
    // memberOf on a non-member
    [
      {
        '.': root,
        './x': {
          kind: 'non-package',
          type: 'esm',
          browser: false,
          member: false,
          memberOf: './y',
        },
      },
      /only a workspace member/,
    ],
    // explicit '.' is the default and must be omitted
    [
      {
        '.': root,
        './x/pkg': {
          kind: 'published',
          type: 'esm',
          browser: false,
          name: 'x',
          member: true,
          memberOf: '.',
        },
      },
      /omit memberOf/,
    ],
    // memberOf naming a non-root entry
    [
      {
        '.': root,
        './y': {
          kind: 'shared-helper',
          type: 'esm',
          browser: false,
          name: '@s/y-dev',
          private: true,
          member: true,
        },
        './y/pkg': {
          kind: 'published',
          type: 'esm',
          browser: false,
          name: 'y',
          member: true,
          memberOf: './y',
        },
      },
      /not a workspace-root entry/,
    ],
    // a member outside its declared root's subtree
    [
      {
        '.': root,
        './hardhat/v2': {
          ...root,
          name: '@s/cluster',
        },
        './elsewhere/pkg': {
          kind: 'published',
          type: 'esm',
          browser: false,
          name: 'z',
          member: true,
          memberOf: './hardhat/v2',
        },
      },
      /must live inside its installation root/,
    ],
  ];
  for (const [packages, message] of cases) {
    assert.throws(
      () =>
        parseNpmManifest({
          ...base,
          packages,
        }),
      message,
    );
  }
});

test('a pinned source may say its copies are checked by digest only in CI mode, and nothing else', () => {
  const pinned = (ci: unknown): Record<string, unknown> => ({
    $schema: './fhevm-npm/schemas/npm-manifest.schema.json',
    foundry: { version: '1.5.1-stable' },
    packageJson: {
      published: {
        required: ['name'],
        excluded: ['private'],
      },
    },
    packages: {
      '.': {
        kind: 'workspace-root',
        type: 'esm',
        browser: false,
        name: 'workspace',
        private: true,
        member: false,
      },
      './lib/pkg': {
        kind: 'published',
        type: 'esm',
        browser: false,
        name: 'lib',
        member: true,
        vendored: [
          {
            relPath: './src/contracts',
            source: {
              repository: 'https://github.com/example/repository',
              tag: 'v1.2.3',
              commit: '0123456789abcdef0123456789abcdef01234567',
              from: 'contracts',
              ci,
            },
            reason: 'pinned',
          },
        ],
      },
    },
  });

  const parsed = parseNpmManifest(pinned('digest-only'));
  const source = parsed.packages['./lib/pkg']?.vendored?.[0]?.source;
  assert.equal(typeof source === 'object' ? source.ci : undefined, 'digest-only');

  assert.throws(() => parseNpmManifest(pinned('skip')));
});

test('a pinned entry may take its content from a deployed tree, some files from older releases, and exclude files', () => {
  const withVendored = (vendored: Record<string, unknown>): Record<string, unknown> => ({
    $schema: './fhevm-npm/schemas/npm-manifest.schema.json',
    foundry: { version: '1.5.1-stable' },
    packageJson: {
      published: {
        required: ['name'],
        excluded: ['private'],
      },
    },
    packages: {
      '.': {
        kind: 'workspace-root',
        type: 'esm',
        browser: false,
        name: 'workspace',
        private: true,
        member: false,
      },
      './lib/pkg': {
        kind: 'published',
        type: 'esm',
        browser: false,
        name: 'lib',
        member: true,
        vendored: [vendored],
      },
    },
  });
  const source = {
    repository: 'https://github.com/example/upstream',
    tag: 'v1.2.3',
    commit: '89abcdef0123456789abcdef0123456789abcdef',
    from: 'host-contracts/contracts',
    ci: 'digest-only',
    exclude: ['bridge/Bridge.sol'],
  };
  const deployed = {
    repository: 'https://github.com/example/deployed',
    tag: 'main',
    commit: '0123456789abcdef0123456789abcdef01234567',
    from: 'contracts/mainnet/host-contracts',
    folders: ['ACL', 'InputVerifier'],
  };
  const older = {
    tag: 'v1.0.0',
    commit: 'fedcba9876543210fedcba9876543210fedcba98',
    files: ['InputVerifier.sol'],
  };
  const element = {
    relPath: './src/contracts',
    source,
    deployed,
    deployedFromOlder: [older],
    reason: 'pinned',
  };

  const entry = parseNpmManifest(withVendored(element)).packages['./lib/pkg']?.vendored?.[0];
  assert.deepEqual(typeof entry?.source === 'object' ? entry.source.exclude : undefined, ['bridge/Bridge.sol']);
  assert.deepEqual(entry?.deployed?.folders, ['ACL', 'InputVerifier']);
  assert.deepEqual(entry.deployedFromOlder, [older]);

  const cases: ReadonlyArray<[Record<string, unknown>, RegExp]> = [
    [
      {
        ...element,
        source: {
          ...source,
          exclude: [],
        },
      },
      /exclude/,
    ],
    [
      {
        ...element,
        source: {
          ...source,
          exclude: ['../escape.sol'],
        },
      },
      /exclude/,
    ],
    [
      {
        ...element,
        deployed: {
          ...deployed,
          folders: [],
        },
      },
      /folders/,
    ],
    [
      {
        ...element,
        deployed: {
          ...deployed,
          folders: ['ACL', 'ACL'],
        },
      },
      /must not contain duplicate folders/,
    ],
    [
      {
        ...element,
        deployedFromOlder: [],
      },
      /deployedFromOlder/,
    ],
    [
      {
        ...element,
        deployedFromOlder: [
          {
            ...older,
            files: [],
          },
        ],
      },
      /files/,
    ],
    [
      {
        ...element,
        deployedFromOlder: [
          {
            ...older,
            commit: 'v1.0.0',
          },
        ],
      },
      /commit/,
    ],
    [
      {
        ...element,
        deployedFromOlder: [
          older,
          {
            ...older,
            tag: 'v0.9.0',
          },
        ],
      },
      /InputVerifier\.sol is listed in two elements of deployedFromOlder/,
    ],
    [
      {
        relPath: './src/contracts',
        source,
        deployedFromOlder: [older],
        reason: 'r',
      },
      /deployedFromOlder needs deployed/,
    ],
    [
      {
        relPath: './ts',
        files: ['a.ts'],
        source: './common-vendored/src',
        deployed,
        reason: 'copy',
      },
      /only a pinned copy can take its content from a deployed tree/,
    ],
  ];
  for (const [vendored, message] of cases) {
    assert.throws(() => parseNpmManifest(withVendored(vendored)), message);
  }
});

test('a vendored `renamed` map names listed files, distinct sources, and only on a local copy', () => {
  const base = {
    $schema: './fhevm-npm/schemas/npm-manifest.schema.json',
    foundry: { version: '1.5.1-stable' },
    packageJson: {
      published: {
        required: ['name'],
        excluded: ['private'],
      },
    },
  };
  const root = {
    kind: 'workspace-root',
    type: 'esm',
    browser: false,
    name: 'workspace',
    private: true,
    member: false,
  };
  const withVendored = (vendored: Record<string, unknown>): Record<string, unknown> => ({
    ...base,
    packages: {
      '.': root,
      './lib/pkg': {
        kind: 'published',
        type: 'esm',
        browser: false,
        name: 'lib',
        member: true,
        vendored: [vendored],
      },
    },
  });
  const local = {
    relPath: './ts',
    files: ['cleartext-config.ts'],
    source: './common-vendored/src',
    reason: 'copy',
  };

  // The intended shape: the stable destination name, renamed from the generation-named source.
  const ok = parseNpmManifest(
    withVendored({
      ...local,
      renamed: { 'cleartext-config.ts': 'cleartext-config-v14.ts' },
    }),
  );
  assert.deepEqual(ok.packages['./lib/pkg']?.vendored?.[0]?.renamed, {
    'cleartext-config.ts': 'cleartext-config-v14.ts',
  });

  const cases: ReadonlyArray<[Record<string, unknown>, RegExp]> = [
    [
      {
        ...local,
        renamed: {},
      },
      /must not be empty/,
    ],
    [
      {
        ...local,
        renamed: { 'other.ts': 'cleartext-config-v14.ts' },
      },
      /must name a file listed in `files`/,
    ],
    [
      {
        ...local,
        renamed: { 'cleartext-config.ts': 'cleartext-config.ts' },
      },
      /renames a file to its own name/,
    ],
    [
      {
        ...local,
        files: ['a.ts', 'b.ts'],
        renamed: {
          'a.ts': 'x.ts',
          'b.ts': 'x.ts',
        },
      },
      /two destination files name the same source file/,
    ],
    [
      {
        relPath: './src/contracts',
        files: ['A.sol'],
        renamed: { 'A.sol': 'B.sol' },
        source: {
          repository: 'https://github.com/example/repository',
          tag: 'v1.2.3',
          commit: '0123456789abcdef0123456789abcdef01234567',
          from: 'contracts',
        },
        reason: 'pinned',
      },
      /only a local \(in-repository\) copy can be renamed/,
    ],
  ];
  for (const [vendored, message] of cases) {
    assert.throws(() => parseNpmManifest(withVendored(vendored)), message);
  }
});
