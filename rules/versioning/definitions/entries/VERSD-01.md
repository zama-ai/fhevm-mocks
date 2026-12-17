---
id: VERSD-01
tag: STABLE
group: Versioning
name: Central version
short: 'The value of `versions.json#packages.<key>` for a published package: the authority for its version; in a previous generation, it must equal the frozen `package.json`.'
---

## Definition

The central version of a TOPOD-06 published package is the value of `versions.json#packages.<key>`, `<key>` its key
in the TOPOD-03 workspace manifest. It is the authority for the package's version: each VERSD-02 derived version
copies it.

Except in the previous generation of a family (ND-02, `npm-manifest.json#generations.<family>.previous.path`): its
packages are a frozen copy (R-04). Their central version is still the `versions.json` value, which must equal the
copy's `package.json` version; on a mismatch the `versions.json` value changes, never the copy (VERSR-02).

## Test

`./fhevm-npm-cli version list` prints it in the column `central`.
