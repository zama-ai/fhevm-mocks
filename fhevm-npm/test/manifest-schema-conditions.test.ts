import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { ManifestValidationError, parseNpmManifest } from '../manifest.ts';

// The conditions on an entry that the loader checks and JSON Schema can express: the schema states them too,
// so an editor and `check json-schemas` reject what the loader rejects (TOPOR-02.5).

const SCHEMA: unknown = JSON.parse(
  readFileSync(new URL('../schemas/npm-manifest.schema.json', import.meta.url), 'utf8'),
);

const ajv = new Ajv2020({
  strict: false,
  allErrors: true,
});
const validate = ajv.compile(SCHEMA as object);

type Manifest = {
  packages: Record<string, Record<string, unknown>>;
} & Record<string, unknown>;

const LOCAL_COPY: Record<string, unknown> = {
  relPath: './src/local',
  files: ['a.ts'],
  source: './lib/src',
  reason: 'copy',
};

const PINNED_COPY: Record<string, unknown> = {
  relPath: './src/contracts',
  source: {
    repository: 'https://github.com/example/upstream',
    tag: 'v1.2.3',
    commit: '89abcdef0123456789abcdef0123456789abcdef',
    from: 'contracts',
    digest: 'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  },
  reason: 'pinned',
};

const DEPLOYED: Record<string, unknown> = {
  repository: 'https://github.com/example/deployed',
  tag: 'main',
  commit: '0123456789abcdef0123456789abcdef01234567',
  from: 'contracts/mainnet',
  folders: ['ACL'],
};

/**
 * A manifest that both the loader and the schema accept: a dev package, its published payload with consumer
 * tests and two vendored copies, and the two standalone consumers.
 */
function base(): Manifest {
  return structuredClone({
    $schema: './fhevm-npm/schemas/npm-manifest.schema.json',
    foundry: {
      version: '1.5.1-stable',
    },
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
      './lib': {
        kind: 'dev',
        type: 'esm',
        browser: false,
        name: 'lib-dev',
        private: true,
        member: true,
        publishedRelPath: './lib/pkg',
      },
      './lib/pkg': {
        kind: 'published',
        type: 'dual',
        browser: false,
        name: 'lib',
        member: true,
        consumerTests: {
          cjs: ['./consumer/cjs'],
          esm: ['./consumer/esm'],
        },
        vendored: [LOCAL_COPY, PINNED_COPY],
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
}

type Case = {
  readonly name: string;
  readonly change: (manifest: Manifest) => void;
};

const published = (manifest: Manifest): Record<string, unknown> => manifest.packages['./lib/pkg'] ?? {};
const copies = (manifest: Manifest): Record<string, unknown>[] =>
  published(manifest).vendored as Record<string, unknown>[];

const CASES: readonly Case[] = [
  {
    name: 'distribution on an entry that is not published',
    change: (manifest: Manifest) => {
      (manifest.packages['./lib'] ?? {}).distribution = ['npm'];
    },
  },
  {
    name: 'consumerTests on a package that is not distributed on npm',
    change: (manifest: Manifest) => {
      published(manifest).distribution = ['mirror'];
      published(manifest).mirror = {
        repository: 'https://github.com/example/lib',
      };
    },
  },
  {
    name: "the 'mirror' channel without a mirror block",
    change: (manifest: Manifest) => {
      published(manifest).distribution = ['npm', 'mirror'];
    },
  },
  {
    name: "a mirror block without the 'mirror' channel",
    change: (manifest: Manifest) => {
      published(manifest).distribution = ['npm'];
      published(manifest).mirror = {
        repository: 'https://github.com/example/lib',
      };
    },
  },
  {
    name: 'a CJS consumer of an ESM-only package',
    change: (manifest: Manifest) => {
      published(manifest).type = 'esm';
      published(manifest).consumerTests = {
        cjs: ['./consumer/cjs'],
      };
    },
  },
  {
    name: 'an ESM consumer of a CJS-only package',
    change: (manifest: Manifest) => {
      published(manifest).type = 'cjs';
      published(manifest).consumerTests = {
        esm: ['./consumer/esm'],
      };
    },
  },
  {
    name: 'deployed on a local copy',
    change: (manifest: Manifest) => {
      const local = copies(manifest)[0] ?? {};
      local.deployed = DEPLOYED;
    },
  },
  {
    name: 'deployedFromOlder without deployed',
    change: (manifest: Manifest) => {
      const pinned = copies(manifest)[1] ?? {};
      pinned.deployedFromOlder = [
        {
          tag: 'v1.0.0',
          commit: 'fedcba9876543210fedcba9876543210fedcba98',
          files: ['A.sol'],
        },
      ];
    },
  },
  {
    name: 'renamed on a pinned copy',
    change: (manifest: Manifest) => {
      const pinned = copies(manifest)[1] ?? {};
      pinned.files = ['B.sol'];
      pinned.renamed = {
        'B.sol': 'A.sol',
      };
    },
  },
  {
    name: 'memberOf on an entry that is not a member',
    change: (manifest: Manifest) => {
      const consumer = manifest.packages['./consumer/esm'] ?? {};
      consumer.memberOf = './consumer';
    },
  },
];

test('the base manifest of these cases passes the loader and the schema', () => {
  assert.doesNotThrow(() => parseNpmManifest(base()));
  assert.equal(validate(base()), true, JSON.stringify(validate.errors));
});

for (const { name, change } of CASES) {
  test(`the loader and the schema both reject ${name}`, () => {
    const manifest = base();
    change(manifest);

    assert.throws(() => parseNpmManifest(manifest), ManifestValidationError, 'the loader accepts it');
    assert.equal(validate(manifest), false, 'the schema accepts it');
  });
}

// DISTR-01.7: `generations.<family>.previous` is `{ path, origin }`. `origin` is null, or says which repository,
// branch and pinned commit the folder is a copy of, and which files may differ (DISTD-14).

const ORIGIN: Record<string, unknown> = {
  repository: 'https://github.com/example/mocks',
  branch: 'release/0.12.x',
  pin: { tag: 'v0.12.3', commit: 'fedcba9876543210fedcba9876543210fedcba98' },
  differs: ['test/utils/ForkBlock.sol'],
};

/** The base manifest with a family of two dev generations, <vN-1> given as `previous`. */
function withPrevious(previous: unknown): Manifest {
  const manifest = base();
  for (const generation of ['v12', 'v13']) {
    manifest.packages[`./family/${generation}`] = {
      kind: 'dev',
      type: 'esm',
      browser: false,
      name: `family-${generation}-dev`,
      private: true,
      member: true,
      publishedRelPath: `./family/${generation}/pkg`,
    };
  }
  manifest.generations = { family: { current: './family/v13', previous } };
  return manifest;
}

/** `previous` with a full origin, changed by `edit`. */
function previousWith(edit: (previous: Record<string, unknown>) => void): Record<string, unknown> {
  const previous: Record<string, unknown> = { path: './family/v12', origin: structuredClone(ORIGIN) };
  edit(previous);
  return previous;
}

const origin = (previous: Record<string, unknown>): Record<string, unknown> =>
  previous.origin as Record<string, unknown>;

for (const [name, previous] of [
  ['an origin with a pinned tag', previousWith(() => {})],
  ['an origin with no tag', previousWith((p) => delete (origin(p).pin as Record<string, unknown>).tag)],
  ['an origin with no file that differs', previousWith((p) => (origin(p).differs = []))],
  ['a null origin: no branch owns the generation', { path: './family/v12', origin: null }],
] as const) {
  test(`DISTR-01.7: the loader and the schema accept previous with ${name}`, () => {
    const manifest = withPrevious(previous);
    assert.doesNotThrow(() => parseNpmManifest(manifest));
    assert.equal(validate(manifest), true, JSON.stringify(validate.errors));
  });
}

test('DISTR-01.7: the loader gives the previous generation its path and its origin', () => {
  const manifest = parseNpmManifest(withPrevious(previousWith(() => {})));
  assert.deepEqual(manifest.generations?.['family']?.previous, { path: './family/v12', origin: ORIGIN });
});

for (const [name, previous] of [
  ['previous written as a path, the older form', './family/v12'],
  ['previous without origin', { path: './family/v12' }],
  ['previous without path', previousWith((p) => delete p.path)],
  ['previous with a key of its own', previousWith((p) => (p.since = '0.12.0'))],
  ['an origin without repository', previousWith((p) => delete origin(p).repository)],
  ['an origin without branch', previousWith((p) => delete origin(p).branch)],
  ['an origin without pin', previousWith((p) => delete origin(p).pin)],
  ['an origin without differs', previousWith((p) => delete origin(p).differs)],
  ['an origin with a key of its own', previousWith((p) => (origin(p).ref = 'main'))],
  ['a pin without commit', previousWith((p) => delete (origin(p).pin as Record<string, unknown>).commit)],
  [
    'a pin commit that is not 40 hex digits',
    previousWith((p) => ((origin(p).pin as Record<string, unknown>).commit = 'fedcba98')),
  ],
  [
    'a pin tag that is not vX.Y.Z',
    previousWith((p) => ((origin(p).pin as Record<string, unknown>).tag = 'release-0.12')),
  ],
  ['a pin with a key of its own', previousWith((p) => ((origin(p).pin as Record<string, unknown>).branch = 'main'))],
  ['a differs path written with ./', previousWith((p) => (origin(p).differs = ['./test/a.t.sol']))],
  ['a differs path that leaves path', previousWith((p) => (origin(p).differs = ['../v13/package.json']))],
] as const) {
  test(`DISTR-01.7: the loader and the schema both reject ${name}`, () => {
    const manifest = withPrevious(previous);
    assert.throws(() => parseNpmManifest(manifest), ManifestValidationError, 'the loader accepts it');
    assert.equal(validate(manifest), false, 'the schema accepts it');
  });
}
