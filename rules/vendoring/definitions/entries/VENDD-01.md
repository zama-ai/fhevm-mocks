---
id: VENDD-01
tag: STABLE
group: Vendoring
name: Vendored copy
short: 'An element of `vendored` in a workspace manifest entry: a folder `relPath` of the entry holding copies of `source`, and the `reason` there is no dependency instead.'
---

## Definition

A vendored copy is an element of the `vendored` array of a TOPOD-03 workspace manifest entry: `relPath`, from the
entry's key, is its folder; `source` is what it copies; `reason` (`vendored[].reason`) says why the entry holds a copy
instead of a dependency on `source`: no package ships `source`, the entry may not depend on the package that does
(TOPOD-13), or `source` must be read at the copy's commit. A string `source` makes it a VENDD-02 local copy, an object
a VENDD-03 pinned copy; each defines its files and their expected content.

Its copy owner is the entry, or the entry's TOPOD-08 dev owner when the entry is a TOPOD-06 published package.

## Test

The path lies under `<key>/<relPath>` of an element of `npm-manifest.json#packages.<key>.vendored`:
`./fhevm-npm-cli list-vendored` prints one line per copy, starting with that folder. `./fhevm-npm-cli path-status
<path>` prints `status: vendored`, or `frozen` inside a previous generation.
