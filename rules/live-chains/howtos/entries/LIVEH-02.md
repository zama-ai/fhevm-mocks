---
id: LIVEH-02
tag: DRAFT
group: Live chains
title: Regenerate deployed-address copies
short: To rebuild common-vendored/src/fhevm-chains.ts, StdFhevmChains.sol, and DevnetChains.sol from fhevm-chains.config.json (LIVER-02.1, LIVER-02.2).
fixes:
  - LIVER-02.1
  - LIVER-02.2
---

1. For LIVER-02.1: run `./fhevm-npm-cli generate chain-constants`, then `./fhevm-npm-cli sync vendored --local`.
2. For LIVER-02.2: from the workspace root, run `make generate` (no `./fhevm-npm-cli` command yet: LIVEI-06).
