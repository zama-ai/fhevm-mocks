---
id: VENDR-02
tag: GAP
group: Vendoring
short: 'Each file of a local copy equals its expected content, and the folder digest of a pinned copy equals its recorded digest; a copy is never edited by hand.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - VENDI-05
  - VENDI-06
  - VENDI-07
  - VENDI-08
  - VENDI-09
---

## Rule

Terms: VENDD-01 vendored copy, VENDD-02 local copy and its expected content, VENDD-03 pinned copy, VENDD-04 folder
digest, recorded digest.

Scope: every vendored copy, as `./fhevm-npm-cli list-vendored --root {param:root}` (planned) lists them, and the
sources of the local copies. Decided offline.

**VENDR-02.1** The source file of each file of a local copy exists, and the file equals its expected content; the
`from` of each of its `rewrites` occurs in its source file.

**VENDR-02.2** The folder digest of a pinned copy's `relPath` equals its recorded digest.

Never edit a copy, or type a digest, by hand. To change a local copy: edit `source`, then `./fhevm-npm-cli sync
vendored`. To move a pin: `bump vendored <key> --tag <tag>` or `--commit <sha>`, with the generation key if any. To move
`deployed`: edit `deployed.commit`, then `bump vendored <key> --tag <current tag>`. After a `foundry.version` change:
`sync vendored`, then the `bump vendored` its findings name.

## Check

Script: `./fhevm-npm-cli check --rule VENDR-02 --root {param:root}` (planned), run from the validator's repository.
Each line is one finding, under the sub-rule ID it starts with. Exit 0: VENDR-02 holds. Exit 1: findings. Exit 2: not
decided. Level: TypeScript. Today `sync vendored --check` and `check vendored-origin` decide .1 and .2, under
the tags `vendored-sync`, `vendored-origin` and `NR-42a`.

Until it exists: `rules/vendoring/checks/VENDR-02.sh {param:root}`, run from the validator's repository. It runs today's
commands, which print the old IDs and check more than VENDR-02; exit 0 proves nothing on the open issues.
