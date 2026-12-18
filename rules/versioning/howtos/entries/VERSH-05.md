---
id: VERSH-05
tag: DRAFT
group: Versions
title: Order the keys of versions.json
short: When the keys of `versions.json#packages` are not in the order of the manifest, put them in that order.
fixes:
  - VERSR-01.3
---

1. Write the keys of `versions.json#packages` in the order that the VERSR-01.3 finding prints, each with its value
   unchanged.
2. Run `./fhevm-npm-cli version apply`. When it refuses or fails, fix what its output names, and run it again.
