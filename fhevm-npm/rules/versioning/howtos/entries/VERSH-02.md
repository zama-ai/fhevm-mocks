---
id: VERSH-02
tag: DRAFT
group: Versions
title: Restore the derived versions
short: When `versions.json` holds the right version and a derived version differs from it, write the derived versions from it again.
fixes:
  - VERSR-02.1
  - VERSR-02.2
  - VERSR-02.5
---

1. Restore each derived version (VERSD-02) you edited by hand: `git restore <path>`. Leave `versions.json` as it is.
2. Run `./fhevm-npm-cli version apply`, on a clean tree. When it refuses or fails, fix what its output names, and run
   it again.
3. Run `./fhevm-npm-cli sync hh-v2-constants` (VERSR-02.5).
