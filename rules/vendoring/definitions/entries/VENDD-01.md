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
instead of a dependency on `source`: no package ships `source`; the package that does is a TOPOD-13 private
development package and the entry a TOPOD-06 published package, whose consumers npm could not install it for; or
`source` must be read at the copy's commit. A string `source` makes it a VENDD-02 local copy, an object
a VENDD-03 pinned copy; each defines its files and their expected content.

Its copy owner is the entry, or the entry's TOPOD-08 dev owner when the entry is a TOPOD-06 published package.

## Test

The path is a file that a local copy lists (VENDD-02), or lies at or under the `relPath` of a pinned copy (VENDD-03):
`./fhevm-npm-cli list-vendored` prints one line per copy, starting with its folder, and `./fhevm-npm-cli path-status
<path>` prints a `source:` line for the path.
