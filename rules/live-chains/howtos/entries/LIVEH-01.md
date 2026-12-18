---
id: LIVEH-01
tag: DRAFT
group: Live chains
title: Sync fhevm-chains.config.json and regenerate copies
short: To catch up with the protocol registry or undo a hand edit of fhevm-chains.config.json (LIVER-01.1, LIVER-01.3).
fixes:
  - LIVER-01.1
  - LIVER-01.3
---

1. Run `./fhevm-npm-cli sync fhevm-chains --latest`.
2. Follow LIVEH-02.
