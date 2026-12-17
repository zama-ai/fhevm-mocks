---
id: PKGFR-04
tag: GAP
group: package.json fields
short: The top-level keys of each package.json listed by PKGFD-01 follow `packageJsonFieldOrder`, then the rest by `localeCompare`; `scripts` keys in code-unit order; no top-level `//` key.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - PKGFI-12
---

## Rule

Terms: PKGFD-01 listed package.json.

Scope: every PKGFD-01 listed package.json, `./fhevm-npm-cli list-packages --root {param:root}`.

**PKGFR-04.1** The top-level keys come in the order of `packageJsonFieldOrder` in `fhevm-npm/package-json-order.ts`;
the keys that list does not name come after them, in the order of JavaScript's `localeCompare`.

**PKGFR-04.2** The keys of `scripts` are in UTF-16 code-unit order, JavaScript's default `sort`: `check-x` before
`check:x`, `Z` before `a`.

**PKGFR-04.3** No top-level key is `//`.

Not PKGFR-04: the order of `workspaces`, which is never sorted (TOPOR-03); the key order of the dependency sections,
`check dependencies` (`dependencies-order`, no rule yet).

To fix .1, .2: `./fhevm-npm-cli check package-json --sort --root {param:root}`, which writes every listed package.json,
those of the previous generation included (PKGFI-12). To change the order: edit `packageJsonFieldOrder`, then run the
fix. Files of the previous generation: R-04.

## Check

Script: `./fhevm-npm-cli check --rule PKGFR-04 --root {param:root}`. Each line is one finding, under the sub-rule ID it
starts with. Exit 0: PKGFR-04 holds. Exit 1: findings. Exit 2: not decided, for a listed package.json that the loader
refuses. `./fhevm-npm-cli check package-json --root {param:root}` prints the same findings under `NR-11`,
`scripts-order` and `package-json`. Level: TypeScript.
