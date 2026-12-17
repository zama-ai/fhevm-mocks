---
id: DISTR-07
tag: HOLD
group: Destinations
short: An npm-published entry with a `tree` Git copy or a Soldeer copy puts the same files, with the same bytes, on npm as there.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: DISTD-01 distribution entry, DISTD-04 npm-distributed package, DISTD-06 render.

Scope: every DISTD-04 npm-published entry with `git.content.kind: tree` or with `soldeer`, at the checked-out commit.
Level: TypeScript.

**DISTR-07.1** The files `publish pack` makes for the entry equal its tracked files, path by path and byte by byte.

## Check

Script: `./fhevm-npm-cli check --rule DISTR-07 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: DISTR-07 holds. Exit 1: findings. Exit 2: not decided, as
for a root with no Git history. `./fhevm-npm-cli check distribution npm-equals-git [key] --root {param:root}` prints the
same findings, for one entry or for every entry in scope.
