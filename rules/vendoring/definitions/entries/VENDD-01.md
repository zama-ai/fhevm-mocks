---
id: VENDD-01
tag: STABLE
group: Vendoring
name: Vendored copy
short: "An element of a workspace manifest entry's `vendored`: files of the entry that copy a `source` it cannot import."
---

## Definition

A vendored copy is an element of the `vendored` array of a TOPOD-03 workspace manifest entry: `relPath`, from the
entry's key, is its destination folder; `source` is what it copies; `reason` says why the entry cannot import `source`.
A string `source` makes it a VENDD-02 local copy, an object a VENDD-03 pinned copy; each defines its files and their
expected content.

Its owner is the entry, or the entry's TOPOD-08 dev owner when the entry is a TOPOD-06 published package.

## Test

`./fhevm-npm-cli path-status <path>`, on a file of the copy or a pinned copy's folder, prints a `reason:` line naming
the source, and `status: vendored` unless another status, such as `frozen`, wins.
