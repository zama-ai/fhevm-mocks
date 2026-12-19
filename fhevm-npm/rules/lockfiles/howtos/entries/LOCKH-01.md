---
id: LOCKH-01
tag: DRAFT
group: Lockfiles
title: Add a missing lockfile
short: When an installation root, a standalone project or a registered consumer has no committed lockfile, create it.
fixes:
  - LOCKR-01.1
---

1. For a consumer lockfile, run `./fhevm-npm-cli test-consumer-regenerate-package-lock <consumer>`, with the consumer
   the finding names. For any other lockfile, run `npm install` in its holder
   (LOCKI-20).
