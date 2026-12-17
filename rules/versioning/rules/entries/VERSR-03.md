---
id: VERSR-03
tag: HOLD
group: Versioning
short: 'In the rendered `package.json` of a package npm publishes, each `file:` link to another published package becomes the VERSD-03 rendered range of the package it resolves to by folder.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: VERSD-03 rendered range, DISTD-04 npm-distributed package, DISTD-06 render.

Scope: the DISTD-04 npm-distributed packages that are npm-published: those `./fhevm-npm-cli version list --root
{param:root}` prints with `npm` or `npm+…` in the column `distribution`, never `npm:none`.

**VERSR-03.1** In the rendered `package.json` that `publish render` prints, and in the DISTD-06 npm render (the tarball
`publish pack` makes), each dependency that the source `package.json` declares as a `file:` link to another published
package carries the rendered range of the package the link resolves to by folder, not by name.

Not VERSR-03: a dependency that is no `file:` link, NR-15; a `file:` spec left in the tarball, NR-63; the `package.json`
of a Git `rendered` render (DISTD-06), which no check judges yet.

## Check

Script: `./fhevm-npm-cli check --rule VERSR-03 --root {param:root}` proves that the rendered `package.json` follows
VERSD-03, with no pack: it derives the range with the renderer's own formula, so its exit 0 says nothing of a tarball.
After `./fhevm-npm-cli publish pack <key>`, `./fhevm-npm-cli publish check <key>` judges the DISTD-06 npm render, its
range findings under VERSR-03.1; without the tarball it exits 2. Each line is one finding, under the sub-rule ID it
starts with. Exit 0: VERSR-03 holds. Exit 1: findings. Exit 2: not decided. Level: TypeScript.

Among its own findings, `./fhevm-npm-cli publish rehearse` prints those of `publish check`.
