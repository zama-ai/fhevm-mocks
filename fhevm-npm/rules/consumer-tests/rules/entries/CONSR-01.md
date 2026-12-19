---
id: CONSR-01
tag: GAP
group: Consumer tests
short: 'Every dev owner of an npm-distributed payload defines `test:consumer`, registers at least one consumer per exposed module format, and every registered consumer satisfies its kind, privacy, format, script, link, and lockfile rules.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - CONSI-01
---

## Rule

Terms: TOPOD-06 published package, TOPOD-08 dev owner, DISTD-04 npm-distributed payload, DISTD-05 Git-only package,
CONSD-01 registered consumer.

Scope: every DISTD-04 npm-distributed payload, its TOPOD-08 dev owner, every CONSD-01 registered consumer, and every
caller (Makefile targets and CI workflows) in `{param:root}`.

**CONSR-01.1** Every dev owner of an npm-distributed payload defines `package.json#scripts["test:consumer"]`; callers
invoke only `test:consumer`, never internal `test:consumer:*` stages.

**CONSR-01.2** Every npm-distributed payload registers at least one CONSD-01 registered consumer for every module
format it exposes (`cjs`, `esm`, or both).

**CONSR-01.3** Every registered consumer has manifest `kind` either: (a) non-member `standalone` with `private: true`
and a committed `package-lock.json`, or (b) workspace-member `internal-consumer` (with `private: true`) or DISTD-05
Git-only TOPOD-06 `published` package; it executes as the registered module format, defines a non-empty `test` script,
and directly links the tested payload through a directory `file:` dependency.

Not CONSR-01.3: general lockfile presence rules (`LOCKR-01.1`).
