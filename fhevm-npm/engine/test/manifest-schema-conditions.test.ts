import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { ManifestValidationError, parseNpmManifest } from '../manifest.ts';

// The conditions on an entry that the loader checks and JSON Schema can express: the schema states them too,
// so an editor and `check json-schemas` reject what the loader rejects (TOPOR-02.5).

const SCHEMA: unknown = JSON.parse(
  readFileSync(new URL('../../schemas/npm-manifest.schema.json', import.meta.url), 'utf8'),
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
  reason: 'dev-package',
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
  reason: 'source-commit',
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
      dev: { required: [], excluded: [] },
      'shared-helper': { required: [], excluded: [] },
      'internal-consumer': { required: [], excluded: [] },
      standalone: { required: [], excluded: [] },
      'non-package': { required: [], excluded: [] },
      'workspace-root': { required: [], excluded: [] },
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
        distribution: { npm: { release: 'here', since: '0.0.1' } },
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
      (manifest.packages['./lib'] ?? {}).distribution = { npm: { release: 'here', since: '1.0.0' } };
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
    name: 'a vendored reason in prose (VENDD-01)',
    change: (manifest: Manifest) => {
      (copies(manifest)[0] ?? {}).reason = 'copy';
    },
  },
  {
    name: 'a vendored reason that VENDD-01 does not list',
    change: (manifest: Manifest) => {
      (copies(manifest)[0] ?? {}).reason = 'private-package';
    },
  },
  {
    name: 'a vendored note that is not a string',
    change: (manifest: Manifest) => {
      (copies(manifest)[0] ?? {}).note = 1;
    },
  },
  {
    name: 'an empty vendored note',
    change: (manifest: Manifest) => {
      (copies(manifest)[0] ?? {}).note = '';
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

test('the loader and the schema both accept a pinned copy without tag: the commit decides (VENDD-03)', () => {
  const manifest = base();
  delete ((copies(manifest)[1] ?? {}).source as Record<string, unknown>).tag;

  assert.doesNotThrow(() => parseNpmManifest(manifest), 'the loader rejects it');
  assert.equal(validate(manifest), true, JSON.stringify(validate.errors));
});

for (const reason of ['no-package', 'dev-package', 'source-commit']) {
  test(`the loader and the schema both accept the vendored reason ${reason}, with or without a note (VENDD-01)`, () => {
    for (const note of [undefined, 'why, in prose']) {
      const manifest = base();
      const copy = copies(manifest)[0] ?? {};
      copy.reason = reason;
      if (note !== undefined) {
        copy.note = note;
      }

      assert.equal(parseNpmManifest(manifest).packages['./lib/pkg']?.vendored?.[0]?.reason, reason);
      assert.equal(validate(manifest), true, JSON.stringify(validate.errors));
    }
  });
}

// DISTR-01.1 to DISTR-01.6: `distribution` is an object keyed by destination, `npm`, `git` and `soldeer`.

const HASH = '0123456789abcdef0123456789abcdef01234567';

const NPM_HERE = { release: 'here', since: '0.13.0' };

const GIT_ONE_WAY = {
  repository: 'https://github.com/example/lib',
  content: { kind: 'tree' },
  history: { layout: 'lines', since: '0.13.0' },
  sync: { mode: 'one-way' },
};

const GIT_TWO_WAY = {
  repository: 'https://github.com/example/template',
  content: { kind: 'rendered' },
  history: { layout: 'main', since: null },
  sync: { mode: 'two-way', base: null, baseSource: null },
  destinationOnly: ['.github/**'],
};

/** The base manifest, with `distribution` set on the published payload, its consumer tests dropped unless `npm`. */
function withDistribution(distribution: unknown): Manifest {
  const manifest = base();
  published(manifest).distribution = distribution;
  if (typeof distribution === 'object' && distribution !== null && !('npm' in distribution)) {
    delete published(manifest).consumerTests;
  }
  return manifest;
}

/** A full `distribution` (npm, a one-way git, soldeer) changed by `edit`. */
function distributionWith(edit: (distribution: Record<string, Record<string, unknown>>) => void): unknown {
  const distribution = structuredClone({
    npm: NPM_HERE,
    git: GIT_ONE_WAY,
    soldeer: { name: '@lib', since: '0.14.1' },
  }) as Record<string, Record<string, unknown>>;
  edit(distribution);
  return distribution;
}

/** A Git-only `distribution` with a two-way destination, changed by `edit`. */
function twoWayWith(edit: (git: Record<string, unknown>) => void): unknown {
  const git = structuredClone(GIT_TWO_WAY) as Record<string, unknown>;
  edit(git);
  return { git };
}

const sub = (record: Record<string, unknown>, key: string): Record<string, unknown> =>
  record[key] as Record<string, unknown>;

for (const [name, distribution] of [
  ['npm, a one-way git and soldeer', distributionWith(() => {})],
  ['npm alone', { npm: NPM_HERE }],
  ['npm not released here', { npm: { release: 'none' } }],
  ['a two-way git with nothing released yet', twoWayWith(() => {})],
  [
    'a two-way git with a release and a base',
    twoWayWith((git) => {
      sub(git, 'history').since = '0.14.0';
      git.sync = { mode: 'two-way', base: HASH, baseSource: HASH };
    }),
  ],
  ['a two-way git without destination-only files', twoWayWith((git) => delete git.destinationOnly)],
  ['soldeer not published yet', distributionWith((d) => ((d.soldeer ?? {}).since = null))],
] as const) {
  test(`DISTR-01: the loader and the schema accept distribution with ${name}`, () => {
    const manifest = withDistribution(distribution);
    assert.doesNotThrow(() => parseNpmManifest(manifest));
    assert.equal(validate(manifest), true, JSON.stringify(validate.errors));
  });
}

test('DISTR-01: the loader gives the entry its distribution as written', () => {
  const distribution = distributionWith(() => {});
  const manifest = parseNpmManifest(withDistribution(distribution));
  assert.deepEqual(manifest.packages['./lib/pkg']?.distribution, distribution);
});

for (const [name, distribution] of [
  // DISTR-01.1
  ['the older list form', ['npm']],
  ['no destination', {}],
  ['a destination of its own', distributionWith((d) => (d.mirror = { repository: 'https://github.com/example/lib' }))],
  ['soldeer without npm', distributionWith((d) => delete d.npm)],
  ['soldeer with npm not released here', distributionWith((d) => (d.npm = { release: 'none' }))],
  // DISTR-01.2
  ['npm without release', distributionWith((d) => delete (d.npm ?? {}).release)],
  ['an npm release of its own', distributionWith((d) => ((d.npm ?? {}).release = 'later'))],
  ['npm released here without since', distributionWith((d) => delete (d.npm ?? {}).since)],
  ['npm not released here, with since', { npm: { release: 'none', since: '0.13.0' } }],
  ['an npm since with a prerelease part', distributionWith((d) => ((d.npm ?? {}).since = '0.13.0-rc.1'))],
  ['an npm since written with v', distributionWith((d) => ((d.npm ?? {}).since = 'v0.13.0'))],
  ['an npm key of its own', distributionWith((d) => ((d.npm ?? {}).tag = 'latest'))],
  // DISTR-01.3
  ['git without repository', distributionWith((d) => delete (d.git ?? {}).repository)],
  ['git without content', distributionWith((d) => delete (d.git ?? {}).content)],
  ['git without history', distributionWith((d) => delete (d.git ?? {}).history)],
  ['git without sync', distributionWith((d) => delete (d.git ?? {}).sync)],
  ['a repository off github.com', distributionWith((d) => ((d.git ?? {}).repository = 'https://gitlab.com/a/b'))],
  [
    'a repository with a path below it',
    distributionWith((d) => ((d.git ?? {}).repository = 'https://github.com/a/b/c')),
  ],
  ['a content kind of its own', distributionWith((d) => (sub(d.git ?? {}, 'content').kind = 'archive'))],
  ['a history layout of its own', distributionWith((d) => (sub(d.git ?? {}, 'history').layout = 'trunk'))],
  ['a sync mode of its own', distributionWith((d) => (sub(d.git ?? {}, 'sync').mode = 'both'))],
  ['two-way on release lines', twoWayWith((git) => (sub(git, 'history').layout = 'lines'))],
  ['a git key of its own', distributionWith((d) => ((d.git ?? {}).branch = 'main'))],
  ['a content key of its own', distributionWith((d) => (sub(d.git ?? {}, 'content').filter = ['a']))],
  ['a history key of its own', distributionWith((d) => (sub(d.git ?? {}, 'history').tag = 'v1'))],
  // DISTR-01.4
  ['two-way without base', twoWayWith((git) => delete sub(git, 'sync').base)],
  ['two-way without baseSource', twoWayWith((git) => delete sub(git, 'sync').baseSource)],
  ['one-way with a base', distributionWith((d) => (sub(d.git ?? {}, 'sync').base = HASH))],
  ['one-way with a baseSource', distributionWith((d) => (sub(d.git ?? {}, 'sync').baseSource = HASH))],
  [
    'a base that is not a full commit hash',
    twoWayWith((git) => (git.sync = { mode: 'two-way', base: 'abc', baseSource: 'abc' })),
  ],
  [
    'a base without its baseSource',
    twoWayWith((git) => (git.sync = { mode: 'two-way', base: HASH, baseSource: null })),
  ],
  [
    'a baseSource without its base',
    twoWayWith((git) => (git.sync = { mode: 'two-way', base: null, baseSource: HASH })),
  ],
  ['two-way with a release and no base', twoWayWith((git) => (sub(git, 'history').since = '0.14.0'))],
  ['a sync key of its own', twoWayWith((git) => (sub(git, 'sync').branch = 'main'))],
  // DISTR-01.5
  ['destination-only files on a one-way destination', distributionWith((d) => ((d.git ?? {}).destinationOnly = ['a']))],
  ['a destination-only glob written with ./', twoWayWith((git) => (git.destinationOnly = ['./.github/**']))],
  // DISTR-01.6
  ['soldeer without name', distributionWith((d) => delete (d.soldeer ?? {}).name)],
  ['soldeer without since', distributionWith((d) => delete (d.soldeer ?? {}).since)],
  ['a soldeer since with a prerelease part', distributionWith((d) => ((d.soldeer ?? {}).since = '0.14.1-rc.1'))],
  ['a soldeer key of its own', distributionWith((d) => ((d.soldeer ?? {}).version = '0.14.1'))],
  ['a history without since', distributionWith((d) => delete sub(d.git ?? {}, 'history').since)],
  ['a history since that is not a version', distributionWith((d) => (sub(d.git ?? {}, 'history').since = 'latest'))],
] as const) {
  test(`DISTR-01: the loader and the schema both reject distribution with ${name}`, () => {
    const manifest = withDistribution(distribution);
    assert.throws(() => parseNpmManifest(manifest), ManifestValidationError, 'the loader accepts it');
    assert.equal(validate(manifest), false, 'the schema accepts it');
  });
}

test('DISTR-01.1: the loader and the schema both reject consumerTests beside a distribution without npm', () => {
  const manifest = base();
  published(manifest).distribution = { git: GIT_TWO_WAY };
  assert.throws(() => parseNpmManifest(manifest), ManifestValidationError, 'the loader accepts it');
  assert.equal(validate(manifest), false, 'the schema accepts it');
});

test('DISTR-01.1 (c4): the loader and the schema both reject consumerTests on an entry with no distribution', () => {
  const manifest = base();
  assert.ok(published(manifest).consumerTests !== undefined, 'the base entry registers consumer tests');
  delete published(manifest).distribution;
  assert.throws(() => parseNpmManifest(manifest), ManifestValidationError, 'the loader accepts it');
  assert.equal(validate(manifest), false, 'the schema accepts it');
});

test('the loader and the schema both reject the older mirror block', () => {
  const manifest = base();
  published(manifest).mirror = { repository: 'https://github.com/example/lib' };
  assert.throws(() => parseNpmManifest(manifest), ManifestValidationError, 'the loader accepts it');
  assert.equal(validate(manifest), false, 'the schema accepts it');
});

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
