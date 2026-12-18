---
id: DISTR-01
tag: HOLD
group: Declaration
short: '`distribution`, `consumerTests` and `previous` have the shape the schema states: which destinations, which fields each needs, and `null` written for "not yet".'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: TOPOD-03 workspace manifest, TOPOD-06 published package, DISTD-01 distribution entry, DISTD-02 destination,
DISTD-08 since, DISTD-09 layout, DISTD-10 sync mode, DISTD-13 destination-only file, DISTD-14
previous-generation origin.

Scope: `distribution` and `consumerTests` of every entry of the workspace manifest, and
`generations.<family>.previous`, against `{param:root}/fhevm-npm/schemas/npm-manifest.schema.json`.

**DISTR-01.1** Only a `published` entry carries `distribution`, shaped by `$defs.distribution` (at least one
destination; `soldeer` requires `npm.release: here`); `consumerTests` requires `distribution.npm`.

**DISTR-01.2** `distribution.npm` matches `$defs.npmDestination` (`release` is `here` or `none`; `since` is required
with `here` and absent with `none`).

**DISTR-01.3** `distribution.git` matches `$defs.gitDestination` (repository URL, `content.kind`, `history.layout`, and
`sync.mode`; `two-way` requires `main`).

**DISTR-01.4** `git.sync.base` and `git.sync.baseSource` follow `$defs.gitDestination`: present with `two-way` only,
paired as commit hashes or `null`, and non-`null` once `git.history.since` is set.

**DISTR-01.5** `git.destinationOnly` follows `$defs.gitDestination`: present with `two-way` only, with
destination-relative globs.

**DISTR-01.6** `distribution.soldeer` matches `$defs.soldeerDestination`, and both `git.history.since` and
`soldeer.since` are always written (release version, or `null` for "not yet").

**DISTR-01.7** `generations.<family>.previous` matches `$defs.previousGeneration` (`path`, and `origin` as `null` or
its repository, branch, pinned commit, and `differs` paths).

A schema finding on these fields is reported under DISTR-01, not TOPOR-02.1. `previous.path` and `origin.differs[]`
are TOPOR-02 path fields; the globs of `git.destinationOnly` are not.
