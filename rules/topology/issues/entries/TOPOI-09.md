---
id: TOPOI-09
tag: TODO
group: Code
title: A member inside another root never shown failing
short: No test shows check workspaces failing on a member of the `.` root that lies inside another installation root.
---

## Gap

No test shows the check of TOPOR-03.5 failing on a `.` member inside another root, in the real tree.

## Fix

Add a test that fails on such a member, in a copy of the real tree.

Affects TOPOR-03.5.
