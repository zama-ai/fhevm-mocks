---
id: VENDH-01
tag: DRAFT
group: Copies
title: Change a local copy
short: When a file of a local copy must change, change its source file and copy it again.
fixes:
  - VENDR-02.1
---

1. Run `./fhevm-npm-cli path-status <source file>` on the VENDD-02 source file of the copy.
2. When a `copied to:` line of that file, or of the file generated from it, names a copy that `path-status` marks
   `status: frozen`: give the current generation its own source file, a new `renamed` value of its copy, as
   `cleartext-config-v13.ts` and `cleartext-config-v14.ts` do, so the frozen copy keeps its source. When it cannot,
   list the frozen file in `generations.<family>.previous.origin.differs` (DISTD-14).
3. Change the source file, the way its `path-status` says.
4. Run `./fhevm-npm-cli sync vendored --local`. It writes every local copy.
5. Once the change is committed, run `./fhevm-npm-cli check generation-parity` (NR-27): it reads `HEAD`, and no
   `check --rule VENDR-<NN>` sees a change that reaches a frozen copy (VENDI-20).
