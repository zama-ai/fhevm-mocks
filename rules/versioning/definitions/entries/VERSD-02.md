---
id: VERSD-02
tag: STABLE
group: Versioning
name: Derived version
short: A value at one of the places VERSR-02 lists; each must equal its VERSD-01 central version byte for byte.
---

## Definition

A derived version is a value at one of the places VERSR-02.1 to VERSR-02.5 name; each must equal its VERSD-01 central
version byte for byte. A VERSD-03 rendered range is not one, nor a version in any other place.

## Test

`./fhevm-npm-cli version list --places` prints each one: file, field, value, writer (`none` in a previous generation)
and sub-rule; a value it does not print is not one.
