---
id: VERSD-02
tag: STABLE
group: Versioning
name: Derived version
short: A copy of a VERSD-01 central version in a file other than `versions.json`.
---

## Definition

A derived version is a copy of a VERSD-01 central version in a file other than `versions.json`.

## Test

`./fhevm-npm-cli version list --places` (planned) prints each place of each package: file, field, value, writer, and
the rule that owns it, or `none`.
