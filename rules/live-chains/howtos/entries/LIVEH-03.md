---
id: LIVEH-03
tag: DRAFT
group: Live chains
title: Raise a pinned forge-fhevm-std fork block
short: To raise a pinned block in ALL_TESTS.json that is earlier than its chain's seededAtBlock (LIVER-03.3).
fixes:
  - LIVER-03.3
---

1. Run `./fhevm-npm-cli check fhetest-consistency` to see the offending test ID, chain ID, and required
   `seededAtBlock`.
2. In `ALL_TESTS.json`, set that test chain's `block` to `seededAtBlock` (or a confirmed later block on that chain).
