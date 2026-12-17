---
id: VENDR-02
tag: GAP
group: Vendoring
short: Each file of a local copy equals its expected content, the folder digest of a pinned copy equals its recorded digest; no copy is edited by hand, and a pin in a previous generation does not move.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - VENDI-18
  - VENDI-20
  - VENDI-21
---

## Rule

Terms: ND-02 live generation, VENDD-01 vendored copy, its copy owner and its writer, VENDD-02 local copy and its
expected content, VENDD-03 pinned copy, VENDD-04 folder digest, recorded digest.

Scope: every vendored copy, as `./fhevm-npm-cli list-vendored --root {param:root}` lists them, and the
sources of the local copies. Decided offline.

**VENDR-02.1** The source file of each file of a local copy exists, and the file equals its expected content; the
`from` of each of its `rewrites` occurs in its source file.

**VENDR-02.2** The folder digest of a pinned copy's `relPath` equals its recorded digest.

**VENDR-02.3** No copy and no recorded digest is edited by hand.

**VENDR-02.4** The pin of a copy inside a previous generation does not move on this branch (R-04, NR-27).

To change a local copy: change its VENDD-02 source file, the way that file's own `path-status` says, then run
`./fhevm-npm-cli sync vendored --local`, which writes every local copy. When a `copied to:` line of that file, or of
the file generated from it, names a copy that `path-status` marks `status: frozen`: first give the current generation
its own source file (a new `renamed` value, as `cleartext-config-v13.ts` and `cleartext-config-v14.ts` do), so the
frozen copy keeps its source; else list the frozen file in `generations.<family>.previous.origin.differs` (DISTD-14).
Then commit, and run `./fhevm-npm-cli check generation-parity` (NR-27), which reads `HEAD`.

To undo an edit of a copy: `./fhevm-npm-cli sync vendored --local` for a local copy, `./fhevm-npm-cli sync vendored`
for a pinned one, which reads upstream, needs `forge` at `foundry.version`, and moves neither the pin nor the digest;
`make generate` runs it.

To move a pin: `./fhevm-npm-cli bump vendored <package> --tag <tag>`, or `--commit <sha>`, with `--check` first: it
writes nothing and prints what would move. `<package>` is the folder that the `writer` of `list-vendored --pinned`
names: the folder of the current generation that holds the copy (a previous one is frozen: VENDR-02.4), else its copy
owner. The command moves the pinned copies under it from one repository, so the copies of VENDR-01.5 move together; add
`--repository <url>` when they name more than one. On a copy with `deployed`, each deployed file that the new pin
changes gets a VENDR-03.2 finding: list it in `deployedFromOlder` at the tag it was deployed from (VENDD-05), or move
`deployed` too. To move `deployed`: edit `deployed.commit`, and `deployed.folders` and `deployedFromOlder` as VENDD-05
defines them, then `bump vendored <package> --tag <its source.tag>`, or `--commit <its source.commit>` when it has no
tag. After a `foundry.version` change: `sync vendored`, then the `bump vendored` its findings name; on a frozen copy, at
its own `source.tag` (VENDR-02.4), with each file it changes listed in `differs`.

## Check

Script: `./fhevm-npm-cli check --rule VENDR-02 --root {param:root}`.
Each line is one finding, under the sub-rule ID it starts with. Exit 0: VENDR-02.1 and VENDR-02.2 hold. Exit 1:
findings. Exit 2: not decided. Level: TypeScript. No command decides .3 and .4 (VENDI-20).
