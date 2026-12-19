---
id: TOOLH-01
tag: DRAFT
group: Tooling
title: Install the pinned Foundry version
short: To install the Foundry version declared in `npm-manifest.json#foundry.version` (TOOLR-02.1).
fixes:
  - TOOLR-02.1
---

1. Read `foundry.version` from `npm-manifest.json` at the TOPOD-01 workspace root.
2. Run `foundryup --install <version>` with that exact version string.
