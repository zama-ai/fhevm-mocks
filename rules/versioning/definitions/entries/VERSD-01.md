---
id: VERSD-01
tag: STABLE
group: Versioning
name: Central version
short: 'The value of `versions.json#packages.<key>` for a published package: the authority for its version, except in a previous generation, where it follows the `package.json`.'
---

## Definition

The central version of a TOPOD-06 published package is the value of `versions.json#packages.<key>`, `<key>` its key
in the TOPOD-03 workspace manifest. It is the authority for the package's version: each VERSD-02 derived version
copies it.

Except in the previous generation of a family (ND-02, `npm-manifest.json#generations.<family>.previous.path`): its packages are a frozen
copy (R-04), and their central versions follow the copy's `package.json`.

## Test

`./fhevm-npm-cli version list` prints it in the column `central`.
