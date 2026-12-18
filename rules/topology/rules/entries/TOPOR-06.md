---
id: TOPOR-06
tag: GAP
group: Validators
short: A test runs the checks below the repository root, and the gate runs `check manifest-coverage` before any check that loads the workspace manifest.
params:
  - 'root (dir, default .): The repository of the validator: the directory that holds fhevm-npm/ and the Makefile.'
issues:
  - TOPOI-23
  - TOPOI-24
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-02 repository root, TOPOD-18 gate.

Scope: the tests of `{param:root}/fhevm-npm`, and the gate.

**TOPOR-06.1** A test runs each check whose code obtains a repository root with the workspace one directory below the
repository root. Its name contains `below the repository root`.

**TOPOR-06.2** In the gate, `check manifest-coverage` runs before every check that loads the workspace manifest. Before
it, the gate runs only `check fhetest-consistency`, which does not. Every line of the gate runs, and a failure stops it.
