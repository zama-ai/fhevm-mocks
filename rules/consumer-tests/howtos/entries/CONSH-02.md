---
id: CONSH-02
tag: DRAFT
group: Consumer tests
title: Regenerate an isolated consumer lockfile
short: To rebuild a standalone registered consumer's committed package-lock.json (CONSR-01.3).
fixes:
  - CONSR-01.3
---

1. Run `./fhevm-npm-cli test-consumer-regenerate-package-lock <selector>`, where `<selector>` (from
   `./fhevm-npm-cli test-consumer --list`) is the standalone consumer key, npm-distributed payload key, or dev owner
   key.
