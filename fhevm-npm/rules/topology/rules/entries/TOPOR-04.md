---
id: TOPOR-04
tag: HOLD
group: Packages
short: 'A private development package is named `…-dev`, sets `"private": true` and `"version": "0.0.0"`; a published package''s name never ends in `-dev`; every `package.json#name` matches its manifest entry.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: TOPOD-03 workspace manifest, TOPOD-13 private development package, TOPOD-06 published package, TOPOD-12
non-package manifest.

Scope: the `package.json` of each private development package (TOPOR-04.1 to TOPOR-04.3), each published package
(TOPOR-04.4), and every entry of the workspace manifest (TOPOR-04.5), as
`./fhevm-npm-cli list-packages --root {param:root}` lists them with their kind.

**TOPOR-04.1** Its `name` ends in `-dev`.

**TOPOR-04.2** It sets `"private": true`.

**TOPOR-04.3** It sets `"version": "0.0.0"`.

**TOPOR-04.4** The `name` of a published package does not end in `-dev`.

**TOPOR-04.5** Each entry's `package.json#name` equals `packages.<key>.name`; a non-package manifest defines no
`package.json#name`.
