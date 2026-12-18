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

Terms: GENED-02 live generation, VENDD-01 vendored copy, its copy owner and its writer, VENDD-02 local copy and its
expected content, VENDD-03 pinned copy, VENDD-04 folder digest, recorded digest.

Scope: every vendored copy, as `./fhevm-npm-cli list-vendored --root {param:root}` lists them, and the
sources of the local copies. Decided offline.

**VENDR-02.1** The source file of each file of a local copy exists, and the file equals its expected content; the
`from` of each of its `rewrites` occurs in its source file.

**VENDR-02.2** The folder digest of a pinned copy's `relPath` equals its recorded digest.

**VENDR-02.3** No copy and no recorded digest is edited by hand.

**VENDR-02.4** The pin of a copy inside a previous generation does not move on this branch (R-04, GENER-03).
