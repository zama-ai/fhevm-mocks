---
id: VENDD-05
tag: STABLE
group: Vendoring
name: Deployed tree
short: The `.sol` files that a pinned copy's `deployed` names, one folder per deployed contract, at one commit.
---

## Definition

The deployed tree of a VENDD-03 pinned copy that carries `deployed` is the `.sol` files under
`<folder>/contracts/` of each folder of `deployed.folders`, in `deployed.from` of `deployed.repository` at
`deployed.commit`, each at its path below `contracts/`. A file named `<folder>.sol`, at any depth, comes from that
folder when it holds one; any other file from the first folder of `folders` that holds it, so `folders` lists the most recently upgraded
contracts first. `deployed.tag` is a label.
`deployedFromOlder` lists the deployed files, relative to `source.from`, whose `source` text is at an older commit of `source.repository`; nothing is copied from it.

## Test

The `vendored` element of the pinned copy has `deployed`; `./fhevm-npm-cli list-vendored --pinned` prints its
`deployed` and `deployedFromOlder`; `./fhevm-npm-cli check --rule VENDR-03` reads the tree (VENDR-03.2). No command prints which files it gives (VENDI-22).
