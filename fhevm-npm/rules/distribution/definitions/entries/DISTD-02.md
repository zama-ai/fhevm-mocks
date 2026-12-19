---
id: DISTD-02
tag: EVOLVING
group: Destinations
name: Destination
short: 'A place outside the repository that holds the releases of a distribution entry: npm, Git or Soldeer.'
---

## Definition

A destination is one key of the `distribution` of a DISTD-01 distribution entry, at most one of each kind:

- `npm`: npmjs.com, one package `name@X.Y.Z` per version;
- `git`: a GitHub repository, one tag `vX.Y.Z` per VERSD-04 release;
- `soldeer`: soldeer.xyz, one package `name~X.Y.Z` per release.

## Test

`./fhevm-npm-cli path-status <key>` prints its destinations (planned).

## What can change

A new kind of destination is a new key of `distribution`. Two destinations of one kind would make that key a list.
