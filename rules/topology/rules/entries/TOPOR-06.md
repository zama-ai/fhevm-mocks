---
id: TOPOR-06
tag: GAP
group: Validators
short: The checks resolve every workspace path from the workspace root, a test runs them below the repository root, and the gate runs `check manifest-coverage` before any check that loads the workspace manifest.
params:
  - 'root (dir, default .): The repository of the validator: the directory that holds fhevm-npm/ and the Makefile.'
issues:
  - TOPOI-22
  - TOPOI-23
  - TOPOI-24
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-02 repository root, TOPOD-18 gate.

Scope: the code of `{param:root}/fhevm-npm` outside `test/`, its tests, and the gate.

**TOPOR-06.1** The code resolves every path that the workspace manifest or a rule names from the workspace root, never
from the repository root, and never checks such a path against the repository root. The repository root serves git
alone: as the directory of a `git` command, and as the base of `relative(<repository root>, …)` that turns a workspace
path into the pathspec of that command. A pathspec of a `git` command run from the repository root is built that way,
never written as a workspace path.

**TOPOR-06.2** A test runs each check whose code obtains a repository root with the workspace one directory below the
repository root. Its name contains `below the repository root`.

**TOPOR-06.3** In the gate, `check manifest-coverage` runs before every check that loads the workspace manifest. Before
it, the gate runs only `check fhetest-consistency`, which does not. Every line of the gate runs, and a failure stops it.

To add a use of the repository root:

1. Make it git-only, as TOPOR-06.1 says.
2. Run `./fhevm-npm-cli check --rule TOPOR-06 --root {param:root}`.
3. Add each line that a TOPOR-06.1 finding quotes, as the finding quotes it, to
   `rules/topology/checks/TOPOR-06.reviewed.txt`.

## Check

Script: `./fhevm-npm-cli check --rule TOPOR-06 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with.

Exit 0: no finding on TOPOR-06.1 to TOPOR-06.3 as the check reads them. Holes:

- TOPOR-06.1: the check finds a repository root by its name, and the review that lists a use, not the check, judges
  that it serves git alone. A root passed to a parameter of another name is reviewed at the line that passes it
  (TOPOI-22).
- TOPOR-06.2: the check reads the name of the test, not what it covers: review the test with it (TOPOI-23).
- TOPOR-06.3: the check sees only the lines of the gate that call `run-fhevm-npm`, and takes on trust that `check
  fhetest-consistency` loads no workspace manifest (TOPOI-24).

Exit 1: findings. Exit 2: not decided.
