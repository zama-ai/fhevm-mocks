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
`generations.<family>.previous`, against `{param:root}/fhevm-npm/schemas/npm-manifest.schema.json`. Level: schema.

**DISTR-01.1** Only a `kind: published` entry carries `distribution`. `distribution` holds at least one of `npm`,
`git`, `soldeer`, and no other key. `soldeer` requires `npm.release: here`; `consumerTests` requires `distribution.npm`, on any entry.

**DISTR-01.2** `npm.release` is `here` or `none`. `npm.since`, `X.Y.Z` without a prerelease part, is required with
`here` and absent with `none`.

**DISTR-01.3** `git` requires `repository`, `content.kind`, `history.layout` and `sync.mode`.
`git.repository` matches `^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$`; `git.content.kind` is `tree` or
`rendered`; `git.history.layout` is `lines` or `main`; `git.sync.mode` is `one-way` or `two-way`, and `two-way`
requires `main`.

**DISTR-01.4** `git.sync.base` and `git.sync.baseSource` are present with `two-way` and absent with `one-way`: each
a 40-hex commit hash, or `null`, both `null` or neither. With `two-way` and a non-`null` `git.history.since`, they are
not `null`.

**DISTR-01.5** `git.destinationOnly` appears with `two-way` only; each glob is relative to the destination's root,
without `./`.

**DISTR-01.6** `soldeer` requires `name`, a string. `git.history.since` and `soldeer.since` are always written:
`X.Y.Z` without a prerelease part, or `null` for "not yet".

**DISTR-01.7** `previous` is an object with `path` and `origin`, both required. `origin` is `null` or an object
that requires `repository`, `branch`, `pin.commit` and `differs`: `pin.commit` a 40-hex hash, `pin.tag`, if
present, `vX.Y.Z`; each `differs` path relative to `path`, without `./`.

A schema finding on these fields is reported under DISTR-01, not TOPOR-02.1. `previous.path` and `origin.differs[]`
are TOPOR-02 path fields; the globs of `git.destinationOnly` are not.

To add a field: add it to the schema first, then to the loader (TOPOR-02.5).

## Check

Script: `./fhevm-npm-cli check --rule DISTR-01 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: DISTR-01 holds. Exit 1: findings. Exit 2: not decided. Each
finding is a rejection of the loader, which rejects what the schema rejects (TOPOR-02.5); `check --rule TOPOR-02`
leaves these fields out of TOPOR-02.1.

`./fhevm-npm-cli generate exports <export manifest> --check` refuses an export manifest without
`outputs.testConsumers` when its payload is npm-published, since that payload's consumer tests are generated from it.
