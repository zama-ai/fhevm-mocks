---
id: VENDH-02
tag: DRAFT
group: Copies
title: Undo an edit of a copy
short: When a copy was edited by hand, write it again from its source, and leave its pin and its digest as they are.
fixes:
  - VENDR-02.1
  - VENDR-02.2
  - VENDR-02.3
---

1. For a local copy (VENDD-02), run `./fhevm-npm-cli sync vendored --local`.
2. For a pinned copy (VENDD-03), run `./fhevm-npm-cli sync vendored`. It reads upstream and needs `forge` at
   `foundry.version`. It moves neither the pin nor the recorded digest.
