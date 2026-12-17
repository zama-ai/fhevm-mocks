---
id: VENDR-02
tag: HOLD
group: Vendoring
short: Each file of a local copy equals its expected content, and the folder digest of a pinned copy equals its recorded digest; a copy is never edited by hand.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: VENDD-01 vendored copy, VENDD-02 local copy and its expected content, VENDD-03 pinned copy, VENDD-04 folder
digest, recorded digest.

Scope: every vendored copy, as `./fhevm-npm-cli list-vendored --root {param:root}` lists them, and the
sources of the local copies. Decided offline.

**VENDR-02.1** The source file of each file of a local copy exists, and the file equals its expected content; the
`from` of each of its `rewrites` occurs in its source file.

**VENDR-02.2** The folder digest of a pinned copy's `relPath` equals its recorded digest.

Never edit a copy, or type a digest, by hand. To change a local copy: change its VENDD-02 source file, the way that
file's own `path-status` says, then run `./fhevm-npm-cli sync vendored --local`. To move a pin: `./fhevm-npm-cli bump
vendored <prefix> --tag <tag>`, or `--commit <sha>`. `<prefix>` is the folder of the ND-02 live generation that holds
the copy, else the entry's key; the command moves every pinned copy under it, so the copies of VENDR-01.5 move
together. To move `deployed`: edit `deployed.commit`, then `bump vendored <prefix> --tag <its source.tag>`, or
`--commit <its source.commit>` when it has no tag. After a
`foundry.version` change: `sync vendored`, then the `bump vendored` its findings name.

## Check

Script: `./fhevm-npm-cli check --rule VENDR-02 --root {param:root}`, run from the validator's repository.
Each line is one finding, under the sub-rule ID it starts with. Exit 0: VENDR-02 holds. Exit 1: findings. Exit 2: not
decided. Level: TypeScript.
