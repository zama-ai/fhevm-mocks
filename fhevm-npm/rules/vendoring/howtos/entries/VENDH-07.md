---
id: VENDH-07
tag: DRAFT
group: Copies
title: Delete a copy
short: When the reason of a copy no longer holds (VENDR-01.7), delete the copy and depend on the package that ships its source.
fixes:
  - VENDR-01.7
---

1. Remove the element of the copy from `vendored` of its entry in `npm-manifest.json`, and the `vendored` key with
   the last element.
2. Delete the files of the copy.
3. Add a dependency on the package that ships `source` to the entry's `package.json`.
4. For a pinned copy, remove `fhevm.vendoredFrom` from that `package.json` (VENDR-01.4).
5. When the copy owner (VENDD-01) has no copy left, remove its script `check:vendored-origin` (VENDR-01.6).
