---
id: VERSR-03
tag: HOLD
group: Versioning
short: 'In a rendered payload, each `file:` link to another payload becomes the rendered range of the payload the link resolves to by folder.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: VERSD-03 rendered range, DISTD-04 npm-distributed package, DISTD-06 render.

Scope: the DISTD-04 npm-distributed packages that are npm-published: those `./fhevm-npm-cli version list --root
{param:root}` prints with `npm` or `npm+…` in the column `distribution`, never `npm:none`.

**VERSR-03.1** In the `package.json` of the DISTD-06 npm render of the payload (whose diff `publish render` prints), and
in the tarball `publish pack` makes from it, each dependency that the source `package.json` declares as a `file:` link
to another payload carries the rendered range of the payload the link resolves to by folder, not by name.

## Check

Script: `./fhevm-npm-cli check --rule VERSR-03 --root {param:root}` (planned), run from the validator's repository,
judges the `publish render` output. `./fhevm-npm-cli publish check <payload>` judges the packed tarball, its range
findings under VERSR-03.1. Each line is one finding, under the sub-rule ID it starts with. Exit 0: VERSR-03 holds.
Exit 1: findings. Exit 2: not decided. Level: TypeScript.

Until it exists: `rules/versioning/checks/VERSR-03.sh {param:root}`, run from the validator's repository. It judges the `publish render` output of each npm-released payload, each link resolved by folder; the tarball is `publish check`'s, in the publish job.

Agent:

> For each key in scope, run `./fhevm-npm-cli publish render <key> --root {param:root}`. For each `-` line with a
> `file:` path, resolve the path from the key's folder; the `+` line under it must be the rendered range of the
> `central` that `./fhevm-npm-cli version list --root {param:root}` gives that folder. Report each other `+` value with
> the key, the dependency and both values. Nothing found: "VERSR-03 holds".
