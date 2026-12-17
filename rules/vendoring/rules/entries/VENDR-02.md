---
id: VENDR-02
tag: GAP
group: Vendoring
short: Each file of a local copy equals its expected content, and the folder digest of a pinned copy equals its recorded digest; a copy is never edited by hand.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - VENDI-18
  - VENDI-20
---

## Rule

Terms: ND-02 live generation, VENDD-01 vendored copy and its copy owner, VENDD-02 local copy and its expected content, VENDD-03 pinned copy, VENDD-04 folder
digest, recorded digest.

Scope: every vendored copy, as `./fhevm-npm-cli list-vendored --root {param:root}` lists them, and the
sources of the local copies. Decided offline.

**VENDR-02.1** The source file of each file of a local copy exists, and the file equals its expected content; the
`from` of each of its `rewrites` occurs in its source file.

**VENDR-02.2** The folder digest of a pinned copy's `relPath` equals its recorded digest.

Never edit a copy, or type a digest, by hand. A copy inside a previous generation is frozen (R-04, NR-27): never run
its writer on this branch (VENDI-20). To change a local copy: change its VENDD-02 source file, the way that file's own
`path-status` says, then run `./fhevm-npm-cli sync vendored --local`; when a `copied to:` line of that file names a
copy in a previous generation, the change goes to that generation's release branch, or the file is listed in its
`differs` (DISTD-14). To undo an edit of a copy: `./fhevm-npm-cli sync vendored --local` for a local copy,
`./fhevm-npm-cli sync vendored` for a pinned one, which reads upstream, needs `forge` at `foundry.version`, and moves
neither the pin nor the digest; `make generate` runs it. To move a pin: `./fhevm-npm-cli bump vendored <prefix> --tag
<tag>`, or `--commit <sha>`. `<prefix>` is the `writer` that `list-vendored --pinned` prints: the folder of the ND-02
live generation that holds the copy, else its copy owner; the command moves every pinned copy under it, so the copies
of VENDR-01.5 move together. Add `--repository <url>` when the pinned copies under `<prefix>` name more than one
repository. To move `deployed`: edit `deployed.commit`, then `bump vendored <prefix> --tag <its source.tag>`, or
`--commit <its source.commit>` when it has no tag. After a
`foundry.version` change: `sync vendored`, then the `bump vendored` its findings name.

## Check

Script: `./fhevm-npm-cli check --rule VENDR-02 --root {param:root}`, run from the validator's repository.
Each line is one finding, under the sub-rule ID it starts with. Exit 0: VENDR-02 holds. Exit 1: findings. Exit 2: not
decided. Level: TypeScript.
