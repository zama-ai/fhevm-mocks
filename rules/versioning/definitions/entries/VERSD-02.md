---
id: VERSD-02
tag: STABLE
group: Versioning
name: Derived version
short: 'A value outside `versions.json` that must equal a VERSD-01 central version byte for byte: the places VERSR-02 lists.'
---

## Definition

A derived version is a value in a file other than `versions.json` that must equal a VERSD-01 central version byte for
byte: the places VERSR-02 lists. A VERSD-03 rendered range is not one.

## Test

`./fhevm-npm-cli version check` reads each place VERSR-02 lists; `version list --places` (planned) prints them: file,
field, value, writer, and the rule that owns it, or `none`.
