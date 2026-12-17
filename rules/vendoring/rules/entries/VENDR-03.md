---
id: VENDR-03
tag: HOLD
group: Vendoring
short: 'A pinned copy agrees with its upstream at its pin: `source.from` and `source.exclude` exist, each deployed file equals `source` at its commit or an older one, the recorded digest is the implied one, and `source.tag` and each `deployedFromOlder[].tag` name their commit.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - VENDI-18
---

## Rule

Terms: VENDD-03 pinned copy and its pin, VENDD-04 recorded and implied digest, VENDD-05 deployed tree.

Scope: every pinned copy, as `./fhevm-npm-cli list-vendored --pinned --root {param:root}` lists them. Needs the upstream
of each pinned copy (VENDD-03): its trees, read with `gh` or from the download cache, and its tags, read with `git
ls-remote`; and `forge` at `foundry.version`. Without them, not decided.

**VENDR-03.1** `source.from` at `source.commit` holds `.sol` files outside `source.exclude`, and each file of
`source.exclude` is a `.sol` file there.

**VENDR-03.2** Each folder of `deployed.folders` holds `contracts/`. The deployed tree holds no file outside the copy's
files. Each deployed file, formatted, equals the `source` file at `source.commit`, or at the `commit` of the
`deployedFromOlder` element that lists it. Each file of `deployedFromOlder` is in the deployed tree and exists at that
element's `commit`.

**VENDR-03.3** A recorded digest equals the implied digest.

**VENDR-03.4** Each `source.tag`, and the `tag` of each element of `deployedFromOlder`, is a tag of
`source.repository` that names its `commit`. `deployed.tag` is not compared (VENDD-05).

## Check

Script: `./fhevm-npm-cli check --rule VENDR-03 --root {param:root}`.
Each line is one finding, under the sub-rule ID it starts with. Exit 0: VENDR-03 holds. Exit 1: findings. Exit 2: not
decided: an upstream or its tags cannot be read, or `forge` is not at `foundry.version`; that last case leaves .1 to .3
not decided and .4 decided. No CI job runs it. Level: TypeScript.
