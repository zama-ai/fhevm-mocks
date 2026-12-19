---
id: DEPSR-01
tag: GAP
group: Dependencies
short: 'Members link members by relative directory `file:` links (never `file:*.tgz`), and outside consumers link workspace payloads by directory `file:` links.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DEPSI-01
  - DEPSI-02
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-03 workspace manifest, TOPOD-05 member, TOPOD-06 published package,
TOPOD-11 standalone project, DISTD-04 npm-distributed payload.

Scope: every package keyed in TOPOD-03 (including `{param:root}` and TOPOD-11 standalone consumers) in `{param:root}`
and its dependency sections (`dependencies`, `devDependencies`, `peerDependencies`, `optionalDependencies`).

**DEPSR-01.1** Every TOPOD-05 member depending on another TOPOD-05 member (in any dependency section) uses a relative
directory `file:` link resolving to that member's manifest key (never a version, range, or `npm:` alias). When a
DISTD-04 npm-distributed payload links another TOPOD-05 member, that target must be a TOPOD-06 published member with
`distribution.npm.release == "here"`.

**DEPSR-01.2** No package in TOPOD-03 uses a `file:*.tgz` tarball spec for a package name that is a TOPOD-05 member.

**DEPSR-01.3** Every TOPOD-11 standalone consumer installed outside the workspace links every TOPOD-06 published package
of `{param:root}` it depends on by relative directory `file:` link, never by a registry version, range, `file:*.tgz`,
or `npm:` alias.
