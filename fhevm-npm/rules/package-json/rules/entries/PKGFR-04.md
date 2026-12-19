---
id: PKGFR-04
tag: GAP
group: package.json fields
short: The top-level keys of each package.json listed by PKGFD-01 follow `npm-manifest.json#packageJson.fieldOrder`, then the rest by `localeCompare`; `scripts` keys in code-unit order; no top-level `//` key.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - PKGFI-12
---

## Rule

Terms: PKGFD-01 listed package.json.

Scope: every PKGFD-01 listed package.json, `./fhevm-npm-cli list-packages --root {param:root}`.

**PKGFR-04.1** The top-level keys come in the order of `npm-manifest.json#packageJson.fieldOrder`; the keys that list
does not name come after them, in the order of JavaScript's `localeCompare`.

**PKGFR-04.2** The keys of `scripts` are in UTF-16 code-unit order, JavaScript's default `sort`: `check-x` before
`check:x`, `Z` before `a`.

**PKGFR-04.3** No top-level key is `//`.

Not PKGFR-04: the order of `workspaces`, which is never sorted (TOPOR-03); the key order of the dependency sections,
`check dependencies` (`dependencies-order`, no rule yet).
