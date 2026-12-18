import assert from 'node:assert/strict';
import test from 'node:test';

import type { NpmManifest } from '../manifest.ts';
import { vendoredReasonViolations } from '../base/checks/vendoring-rules.ts';

// VENDR-01.7: a copy whose VENDD-01 reason no longer holds is deleted. The check decides `dev-package` and
// `source-commit` from the manifest; `no-package` is not decided by it.

const PIN = {
  repository: 'https://github.com/example/upstream',
  commit: '0'.repeat(40),
  from: 'contracts',
  digest: 'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
};

type Copy = Record<string, unknown>;

/** A workspace with a shared helper `./common`, a published `./pub` and a dev `./dev`, each holding `copies`. */
function manifestWith({
  published = [],
  dev = [],
  helperKind = 'shared-helper',
}: {
  readonly published?: readonly Copy[];
  readonly dev?: readonly Copy[];
  readonly helperKind?: string;
}): NpmManifest {
  return {
    packages: {
      './common': { kind: helperKind, name: '@example/common' },
      './dev': { kind: 'dev', vendored: dev },
      './pub': { kind: 'published', name: '@example/pub', vendored: published },
    },
  } as unknown as NpmManifest;
}

const local = (reason: string): Copy => ({ relPath: './copy', source: './common/src', files: ['a.ts'], reason });
const pinned = (reason: string): Copy => ({ relPath: './pinned', source: PIN, reason });

const messages = (manifest: NpmManifest): readonly string[] =>
  vendoredReasonViolations(manifest).map((violation) => `${violation.subRule ?? ''} ${violation.message}`);

test('VENDR-01.7: the reasons that hold give no finding', () => {
  const manifest = manifestWith({
    published: [local('dev-package'), pinned('no-package')],
    dev: [pinned('source-commit')],
  });

  assert.deepEqual(messages(manifest), []);
});

test('VENDR-01.7: no-package is not decided by the check, whatever the copy', () => {
  assert.deepEqual(messages(manifestWith({ published: [local('no-package')], dev: [pinned('no-package')] })), []);
});

test('VENDR-01.7: dev-package on a copy whose source package is no longer a private development package', () => {
  const found = messages(manifestWith({ published: [local('dev-package')], helperKind: 'published' }));

  assert.equal(found.length, 1, found.join('\n'));
  assert.match(found[0] ?? '', /^VENDR-01\.7 packages\["\.\/pub"\]\.vendored\[0\]\.reason: /);
  assert.match(found[0] ?? '', /\.\/common \(@example\/common\) is kind published/);
  assert.match(found[0] ?? '', /depend on @example\/common instead/);
});

test('VENDR-01.7: dev-package on a copy whose entry is not a published package', () => {
  const found = messages(manifestWith({ dev: [local('dev-package')] }));

  assert.equal(found.length, 1, found.join('\n'));
  assert.match(found[0] ?? '', /^VENDR-01\.7 packages\["\.\/dev"\]\.vendored\[0\]\.reason: /);
  assert.match(found[0] ?? '', /\.\/dev is kind dev, not published/);
});

test('VENDR-01.7: dev-package on a copy whose source no package of the manifest ships', () => {
  const found = messages(manifestWith({ published: [{ ...local('dev-package'), source: './elsewhere/src' }] }));

  assert.equal(found.length, 1, found.join('\n'));
  assert.match(found[0] ?? '', /no package of npm-manifest\.json ships \.\/elsewhere\/src/);
});

test('VENDR-01.7: dev-package on a pinned copy', () => {
  const found = messages(manifestWith({ published: [pinned('dev-package')] }));

  assert.equal(found.length, 1, found.join('\n'));
  assert.match(found[0] ?? '', /a pinned copy/);
});

test('VENDR-01.7: source-commit on a local copy', () => {
  const found = messages(manifestWith({ published: [local('source-commit')] }));

  assert.equal(found.length, 1, found.join('\n'));
  assert.match(found[0] ?? '', /^VENDR-01\.7 packages\["\.\/pub"\]\.vendored\[0\]\.reason: /);
  assert.match(found[0] ?? '', /a local copy/);
});
