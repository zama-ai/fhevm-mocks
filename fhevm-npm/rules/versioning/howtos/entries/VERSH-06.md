---
id: VERSH-06
tag: DRAFT
group: Versions
title: Align a previous-generation version
short: When a package of a previous generation has a central version that differs from its `package.json` version, set the central version to it.
fixes:
  - VERSR-02.1
---

1. Set the value of the package in `versions.json` to the `version` of its `package.json`. Edit nothing inside the
   folder of the previous generation: `version apply` never writes there.
2. Run `./fhevm-npm-cli version apply`. When it refuses or fails, restore every file but `versions.json` with
   `git restore <path>`, fix what its output names, and run it again.
