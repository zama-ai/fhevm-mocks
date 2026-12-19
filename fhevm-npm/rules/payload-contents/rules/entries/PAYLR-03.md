---
id: PAYLR-03
tag: GAP
group: Payload contents
short: 'Every dev owner of an npm-distributed payload defines `check` and `check:publint` (`publint --strict ./pkg`, plus `attw --pack ./pkg` when shipping types), and never calls `pack:tarball` from `compile`.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - PAYLI-03
---

## Rule

Terms: TOPOD-08 dev owner, DISTD-04 npm-distributed payload, PAYLD-02 packaging linter gate.

Scope: every TOPOD-08 dev owner of a DISTD-04 npm-distributed payload in `{param:root}`.

**PAYLR-03.1** The dev owner defines `check` and PAYLD-02 `check:publint`, and every `check:*` script (except
`--check` generator scripts) is invoked directly or transitively by `check`.

**PAYLR-03.2** PAYLD-02 `check:publint` runs `publint --strict ./pkg`, and also `attw --pack ./pkg` when the payload
declares `types` or `typings` (`--profile esm-only` when the payload ships ESM only).

**PAYLR-03.3** `pack:tarball` is never called by a dev owner's `compile` script or in a Makefile compile target
(prerequisite or recipe).
