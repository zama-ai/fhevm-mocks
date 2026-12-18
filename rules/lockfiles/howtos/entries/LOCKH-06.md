---
id: LOCKH-06
tag: DRAFT
group: Lockfiles
title: Regenerate a consumer lockfile
short: When a node of a consumer lockfile resolves a published package to the wrong folder, rebuild that lockfile.
fixes:
  - LOCKR-03.1
  - LOCKR-03.2
---

1. Run `./fhevm-npm-cli test-consumer-regenerate-package-lock <consumer>`, with the consumer the finding names.
