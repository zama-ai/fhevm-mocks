---
id: LOCKH-03
tag: DRAFT
group: Lockfiles
title: Undo a consumer lockfile that another writer changed
short: When a consumer lockfile was written by npm install or by hand outside the allowed fixes, restore it, then regenerate it.
fixes:
  - LOCKR-01.3
---

1. Run `git restore <lockfile>`, with the consumer lockfile the prompt reported.
2. Follow LOCKH-06 for its consumer.
