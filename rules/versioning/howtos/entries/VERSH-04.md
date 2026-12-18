---
id: VERSH-04
tag: DRAFT
group: Versions
title: Regenerate a consumer lockfile
short: When the lockfile of an isolated consumer records another version of a published package, rebuild that lockfile.
fixes:
  - VERSR-02.4
---

1. Run `./fhevm-npm-cli test-consumer-regenerate-package-lock <consumer>`, with the consumer the finding names.
