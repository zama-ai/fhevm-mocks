---
id: LOCKH-07
tag: DRAFT
group: Lockfiles
title: Install the tree of a lockfile again
short: When a node that fits this platform has no package.json on disk, install the tree of its lockfile again.
fixes:
  - LOCKR-04.1
  - LOCKR-04.2
---

1. Run `npm ci` in the folder of the lockfile the finding names (LOCKI-20).
