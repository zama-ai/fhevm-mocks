---
id: TOPOH-01
tag: DRAFT
group: Packages
title: Add a member
short: When a package must join an installation root, make it a member of that root.
fixes:
  - TOPOR-03.2
---

1. In `npm-manifest.json`, give the entry of the package `member: true`, and `memberOf` when its root is not `.`.
2. Add the path of the package to the `workspaces` of its root, relative to the root without a leading `./`
   after every member it depends on (TOPOR-03.2).
3. Install the root again: NR-67 says why npm alone can report the tree up to date while it is not.
