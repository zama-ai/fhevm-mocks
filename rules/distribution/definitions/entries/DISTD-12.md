---
id: DISTD-12
tag: STABLE
group: Git mirror
name: Owned value
short: A value in a file of a Git destination that this repository decides and the destination only renders.
---

## Definition

An owned value is a value in a file of a `two-way` DISTD-10 destination that this repository decides:

- `package.json#version`: the VERSD-01 central version;
- `package.json#name`: the manifest entry;
- the range of a dependency named in `npm-manifest.json#dependencies.pinned` (NR-21);
- a range on another payload: its `file:` link, rendered to its VERSD-03 rendered range.

## Test

`./fhevm-npm-cli check distribution git-sync <key>` names each owned value changed in theirs since base (planned).
