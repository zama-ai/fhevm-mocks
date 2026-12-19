// The four SemVer questions the release tooling asks, answered here so fhevm-npm needs no dependency for
// them (RELEASE_PLAN.md, decision 9): is a value canonical, which of two is newer, is one a prerelease,
// and what range does a generation render to.

export type ParsedVersion = {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  /** Dot-separated identifiers after `-`, empty for a release. */
  readonly prerelease: readonly string[];
};

// Canonical (VERSR-01.1): three numbers without leading zeros, an optional prerelease whose numeric identifiers have
// no leading zero either, no build metadata. The same shape as the pattern of schemas/versions.schema.json.
const IDENTIFIER = String.raw`(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)`;
const CANONICAL = new RegExp(
  String.raw`^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(${IDENTIFIER}(?:\.${IDENTIFIER})*))?$`,
);

/** The parsed version, or undefined when the text is not canonical SemVer. */
export function parseVersion(value: string): ParsedVersion | undefined {
  const match = CANONICAL.exec(value);
  if (match === null) return undefined;
  const [, major, minor, patch, prerelease] = match;
  return {
    major: Number(major),
    minor: Number(minor),
    patch: Number(patch),
    prerelease: prerelease === undefined ? [] : prerelease.split('.'),
  };
}

/**
 * The major a simple dependency spec selects: `1.2.3`, `^1.2.3`, `~1.2.3`, `>=1.2.3` (optionally with a `<`
 * upper bound), or undefined for anything else, such as a `file:` link, an `npm:` alias or a `||` union.
 */
export function rangeMajor(spec: string): number | undefined {
  const match = /^(?:\^|~|>=\s*)?(0|[1-9]\d*)\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\s+<\s*\S+)?$/.exec(spec.trim());
  return match === null ? undefined : Number(match[1]);
}

export function isCanonicalVersion(value: string): boolean {
  return parseVersion(value) !== undefined;
}

export function isPrerelease(version: ParsedVersion): boolean {
  return version.prerelease.length > 0;
}

/** Negative, zero or positive as `left` is older than, equal to or newer than `right` (SemVer §11). */
export function compareVersions(left: ParsedVersion, right: ParsedVersion): number {
  const core = left.major - right.major || left.minor - right.minor || left.patch - right.patch;
  if (core !== 0) return core;
  // A release outranks any prerelease of the same core.
  if (isPrerelease(left) !== isPrerelease(right)) return isPrerelease(left) ? -1 : 1;
  return comparePrerelease(left.prerelease, right.prerelease);
}

// Identifier by identifier: numeric before alphanumeric, numerics by value, the shorter list first.
function comparePrerelease(left: readonly string[], right: readonly string[]): number {
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const [a, b] = [left[index], right[index]];
    if (a === undefined) return -1;
    if (b === undefined) return 1;
    const [numericA, numericB] = [/^\d+$/.test(a), /^\d+$/.test(b)];
    if (numericA && numericB && Number(a) !== Number(b)) return Number(a) - Number(b);
    if (numericA !== numericB) return numericA ? -1 : 1;
    if (a !== b) return a < b ? -1 : 1;
  }
  return 0;
}

/**
 * The range a published tarball carries for a dependency at this central version (VERSD-03, VERSR-03): the version itself as
 * the floor, and a tilde, which stops at the end of its generation. A generation is `major.minor` at every
 * version, and a tilde stays in it both below 1.0 (`~0.13.4` stops before 0.14.0) and from 1.0 on (`~1.0.2` stops
 * before 1.1.0, where a caret would accept 1.1.x, another generation). The floor is the version the payload was
 * built and tested against, so upgrading the payload can never leave a consumer on an older dependency (one
 * missing a fix the payload relies on). A prerelease pins itself exactly.
 */
export function dependencyRange(version: ParsedVersion): string {
  if (isPrerelease(version)) return formatVersion(version);
  return `~${formatVersion(version)}`;
}

/**
 * Does a published release satisfy `range`, as npm reads it? A range `dependencyRange` produces, or any caret or
 * tilde on a release: a caret stays in the minor below 1.0 and in the major from 1.0, a tilde stays in the minor.
 * Anything else is an exact version. Prereleases never satisfy a range.
 */
export function satisfiesDependencyRange(candidate: ParsedVersion, range: string): boolean {
  const operator = range[0];
  if (operator !== '^' && operator !== '~') return formatVersion(candidate) === range;
  const floor = parseVersion(range.slice(1));
  if (floor === undefined || isPrerelease(candidate)) return false;
  const inRange =
    operator === '~' || floor.major === 0
      ? candidate.major === floor.major && candidate.minor === floor.minor
      : candidate.major === floor.major;
  return inRange && compareVersions(candidate, floor) >= 0;
}

export function formatVersion(version: ParsedVersion): string {
  const core = `${version.major}.${version.minor}.${version.patch}`;
  return isPrerelease(version) ? `${core}-${version.prerelease.join('.')}` : core;
}
