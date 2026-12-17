---
id: VENDD-03
tag: STABLE
group: Vendoring
name: Pinned copy
aliases:
  - pinned vendored copy
short: 'A vendored copy of the `.sol` files of a repository folder at a pin: a `commit` and an optional upstream `tag`.'
---

## Definition

A pinned copy is a VENDD-01 vendored copy whose `source` names a `repository`, a folder `from` of it, and a pin
`{ tag?, commit }`: the copy is taken at `commit`, which decides; `tag`, when present, is an upstream tag of
`repository`. `deployed` and `deployedFromOlder` carry commits of their own: `bump vendored` does not move them
(VENDR-02), and VENDR-01.5 does not compare them. `source.ci: "digest-only"` marks a `source.repository` CI cannot read: CI checks
the copy by its VENDD-04 recorded digest, and still reads a VENDD-05 deployed tree.

Its files are the `.sol` files under `source.from` at `source.commit`, minus `source.exclude`, at the same paths
under `relPath`, which holds no other file: any other file changes its VENDD-04 folder digest. Each one's
expected content is the VENDD-05 deployed tree's file when that tree holds one, else the `source` file at `source.commit`,
either one formatted by `forge fmt` at the TOPOD-03 workspace manifest's `foundry.version`.

## Test

`./fhevm-npm-cli list-vendored --pinned` prints the copy, `pinned`, with its pin. The `path-status` `source:` line
of a path of the copy is `<repository>@<tag> <commit> <from>`, or `<repository> <commit> <from>` when there is no
`tag`, followed by the path below `relPath`: it names `source` at its pin, also for a file that the VENDD-05
deployed tree gives.
