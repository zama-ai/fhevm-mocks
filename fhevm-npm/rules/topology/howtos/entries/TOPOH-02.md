---
id: TOPOH-02
tag: DRAFT
group: Packages
title: Remove a member
short: When a package must leave its installation root, undo its membership.
fixes:
  - TOPOR-03.2
---

1. Remove the path of the package from the `workspaces` of its root.
2. In `npm-manifest.json`, remove `member: true`, and `memberOf`, from the entry of the package.
3. Install the root again (NR-67).
