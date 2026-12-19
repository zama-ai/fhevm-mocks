import assert from 'node:assert/strict';
import test from 'node:test';

import {
  compareVersions,
  formatVersion,
  dependencyRange,
  isCanonicalVersion,
  parseVersion,
  satisfiesDependencyRange,
} from '../base/semver.ts';

const v = (text: string) => {
  const parsed = parseVersion(text);
  if (parsed === undefined) throw new Error(`not canonical: ${text}`);
  return parsed;
};

test('canonical SemVer: three numbers, no leading zeros, optional prerelease, no build metadata', () => {
  for (const ok of ['0.0.0', '0.13.0', '1.2.3', '0.14.0-alpha.0', '2.0.0-rc.1', '1.0.0-0a', '1.0.0-x-01']) {
    assert.ok(isCanonicalVersion(ok), ok);
  }
  // VERSR-01.1: a numeric prerelease identifier has no leading zero either.
  for (const bad of ['v1.2.3', '1.2', '01.2.3', '1.2.3+build', '^0.13.0', '1.2.3-', '', '1.0.0-01', '1.0.0-alpha.01']) {
    assert.equal(isCanonicalVersion(bad), false, bad);
  }
  assert.deepEqual(v('0.14.0-alpha.0'), { major: 0, minor: 14, patch: 0, prerelease: ['alpha', '0'] });
  assert.equal(formatVersion(v('0.14.0-alpha.0')), '0.14.0-alpha.0');
});

test('ordering follows SemVer §11: core numerically, a release above its prereleases, identifiers in turn', () => {
  const ascending = ['0.13.0', '0.13.1', '0.14.0-alpha.0', '0.14.0-alpha.1', '0.14.0-beta', '0.14.0', '1.0.0'];
  for (let index = 1; index < ascending.length; index += 1) {
    const [older, newer] = [v(ascending[index - 1] ?? ''), v(ascending[index] ?? '')];
    assert.ok(compareVersions(older, newer) < 0, `${ascending[index - 1]} < ${ascending[index]}`);
    assert.ok(compareVersions(newer, older) > 0);
  }
  assert.equal(compareVersions(v('0.13.0'), v('0.13.0')), 0);
  // Numeric identifiers rank below alphanumeric ones (1.0.0-1 < 1.0.0-alpha).
  assert.ok(compareVersions(v('1.0.0-1'), v('1.0.0-alpha')) < 0);
});

test('the rendered range is the version itself, stopping at the end of its generation; a prerelease pins itself', () => {
  // A generation is major.minor at every version, so the range is always a tilde. Below 1.0 a caret would
  // accept the same versions, but from 1.0 on it would accept 1.3.x, another generation: one operator for both.
  assert.equal(dependencyRange(v('0.13.0')), '~0.13.0');
  // The floor is the version the payload was built against, not the generation's first release: a payload
  // built against 0.13.4 must never resolve to 0.13.0-0.13.3, which may lack a fix it relies on.
  assert.equal(dependencyRange(v('0.13.4')), '~0.13.4');
  assert.equal(dependencyRange(v('0.14.0-alpha.0')), '0.14.0-alpha.0');
  assert.equal(dependencyRange(v('1.2.3')), '~1.2.3');
  assert.equal(dependencyRange(v('1.0.0')), '~1.0.0');
  assert.equal(dependencyRange(v('1.0.0-0')), '1.0.0-0');
});

test('a tilde range stays in its generation, below and above 1.0', () => {
  assert.ok(satisfiesDependencyRange(v('1.0.0'), '~1.0.0'));
  assert.ok(satisfiesDependencyRange(v('1.0.7'), '~1.0.2'));
  assert.equal(satisfiesDependencyRange(v('1.0.1'), '~1.0.2'), false);
  assert.equal(satisfiesDependencyRange(v('1.1.0'), '~1.0.0'), false);
  assert.equal(satisfiesDependencyRange(v('2.0.0'), '~1.0.0'), false);
  assert.ok(satisfiesDependencyRange(v('0.13.5'), '~0.13.4'));
  assert.equal(satisfiesDependencyRange(v('0.14.0'), '~0.13.4'), false);
  assert.equal(satisfiesDependencyRange(v('1.0.1-0'), '~1.0.0'), false);
});

test('a published version satisfies the range from its floor to the end of the generation, never as a prerelease', () => {
  assert.ok(satisfiesDependencyRange(v('0.13.0'), '^0.13.0'));
  assert.ok(satisfiesDependencyRange(v('0.13.9'), '^0.13.0'));
  assert.ok(satisfiesDependencyRange(v('0.13.4'), '^0.13.4'));
  assert.ok(satisfiesDependencyRange(v('0.13.5'), '^0.13.4'));
  // Below the floor: the dependency a hotfix replaced.
  assert.equal(satisfiesDependencyRange(v('0.13.3'), '^0.13.4'), false);
  assert.equal(satisfiesDependencyRange(v('0.14.0'), '^0.13.0'), false);
  assert.equal(satisfiesDependencyRange(v('0.14.0'), '^0.13.4'), false);
  assert.equal(satisfiesDependencyRange(v('0.12.9'), '^0.13.0'), false);
  assert.equal(satisfiesDependencyRange(v('0.13.4-0'), '^0.13.0'), false);
  assert.ok(satisfiesDependencyRange(v('1.5.0'), '^1.0.0'));
  assert.ok(satisfiesDependencyRange(v('1.5.0'), '^1.2.3'));
  assert.equal(satisfiesDependencyRange(v('1.2.2'), '^1.2.3'), false);
  assert.equal(satisfiesDependencyRange(v('2.0.0'), '^1.0.0'), false);
  // An exact range, as a prerelease renders to, matches that version alone.
  assert.ok(satisfiesDependencyRange(v('0.14.0-alpha.0'), '0.14.0-alpha.0'));
  assert.equal(satisfiesDependencyRange(v('0.14.0-alpha.1'), '0.14.0-alpha.0'), false);
});
