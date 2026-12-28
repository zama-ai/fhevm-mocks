---
id: DISTD-05
tag: STABLE
group: Declaration
name: Git-only entry
short: 'A distribution entry with a `git` destination and no npm release: no `npm`, or `npm.release: none`.'
---

## Definition

A Git-only entry is a DISTD-01 distribution entry whose `distribution` has `git` and that is not DISTD-04
npm-published.

## Test

`./fhevm-npm-cli version list` prints, in the `distribution` column of its key, `git:one-way` or `git:two-way` with no
`npm`, or `npm:none+git:one-way` / `npm:none+git:two-way`.

## Examples

- ✅ `./hardhat/v3/fhevm-hardhat-template/pkg`: `git` only.
- ❌ `./foundry/forge-fhevm-std/pkg`: it has `git`, and it is npm-published.
