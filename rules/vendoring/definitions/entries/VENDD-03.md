---
id: VENDD-03
tag: STABLE
group: Vendoring
name: Pinned copy
aliases:
  - pinned entry
  - pinned vendored copy
short: 'A vendored copy of the `.sol` files of a repository folder at a pin: a `commit` and an optional upstream `tag`.'
---

## Definition

A pinned copy is a VENDD-01 vendored copy whose `source` names a `repository`, a folder `from` of it, and a pin
`{ tag?, commit }`: the copy is taken at `commit`, which decides; `tag`, when present, is an upstream tag of
`repository`. `deployed` and `deployedFromOlder` are outside the pin. `"ci": "digest-only"` marks a `repository` CI
cannot read.

Its files are the `.sol` files under `from` at `commit`, minus `exclude`, at the same paths under `relPath`. Each one's
expected content is the VENDD-05 deployed tree's file when that tree holds one, else the `source` file at `commit`,
either one formatted by `forge fmt` at the TOPOD-03 workspace manifest's `foundry.version`.

## Test

`./fhevm-npm-cli path-status <path>` prints `reason: <folder> is vendored from <repository> <tag> <from>`, the
folder being `<key>` joined with `relPath`.
