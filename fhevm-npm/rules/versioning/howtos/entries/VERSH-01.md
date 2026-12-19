---
id: VERSH-01
tag: DRAFT
group: Versions
title: Change a version
short: When a published package needs a new version, change its central version and every derived version with it.
fixes:
  - VERSR-01.1
  - VERSR-01.4
  - VERSR-02.1
  - VERSR-02.2
  - VERSR-02.5
  - VERSR-04.1
---

1. Restore each derived version (VERSD-02) you edited by hand: `git restore <path>`.
2. Edit the value of the package in `versions.json` (VERSD-01) to the new version: one that VERSR-01.1, VERSR-01.4
   and VERSR-04.1 allow. After a VERSR-04.1 finding, at least the release it names. Commit nothing yet (VERSR-04.3).
3. Run `./fhevm-npm-cli version apply`. When it refuses or fails, restore every file but `versions.json` with
   `git restore <path>`, fix what its output names, and run it again.
4. Run `./fhevm-npm-cli sync hh-v2-constants` (VERSR-02.5).
