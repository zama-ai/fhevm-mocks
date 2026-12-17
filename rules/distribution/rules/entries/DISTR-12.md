---
id: DISTR-12
tag: GAP
group: Git mirror
short: 'A two-way destination: push only in sync or ahead, the base invariant holds, an import refuses an owned value, and destination-only files stay theirs.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DISTI-08
---

## Rule

Terms: DISTD-01 distribution entry, VERSD-04 release, DISTD-06 render, DISTD-07 compared file, DISTD-09 layout,
DISTD-10 sync mode, DISTD-11 import, DISTD-12 owned value, DISTD-13 destination-only file, DISTD-16 mirror commit and
push.

Scope: the `git` destination of every distribution entry with `git.sync.mode: two-way`, read on GitHub. Level:
TypeScript, network.

**DISTR-12.1** The DISTD-10 state "rewritten" is a finding. The first write is an import; a push runs only in state
"in sync" or "ahead" (when: DISTR-11.5), and its pull request merges exactly the mirror commit the run tested.

Once `git.sync.base` is set:

**DISTR-12.2** The DISTD-10 base invariant holds at `git.sync.baseSource`. Only a push and an import write
`git.sync.base` and `git.sync.baseSource`; a check after the fact sees the invariant, not the writer.

**DISTR-12.3** The render of the import of theirs equals theirs, on compared files.

**DISTR-12.4** An import stops on a change to an owned value in theirs since base, naming the file, the field and the
owner.

**DISTR-12.5** An import skips a destination-only file (a push keeps it: DISTD-16). A file of the render
that matches a glob of `git.destinationOnly` is a finding. A glob that matches nothing in theirs is reported, not a
finding.

## Check

Script: `./fhevm-npm-cli check --rule DISTR-12 --root {param:root}`, run from the validator's repository; until its
issues are closed, it exits 2 and names them. Each line is one finding, under the sub-rule ID it starts with. Exit 0:
DISTR-12 holds. Exit 1: findings. Exit 2: not decided. It runs `./fhevm-npm-cli check distribution git-sync <key>`
(planned) per entry and prints the state. "No base", "behind" and "diverged" are reported states, not findings;
"rewritten" is a finding: a person decides. A ref not fetched exits 2.
