---
id: PKGFH-03
tag: DRAFT
group: package.json fields
title: Match the manifest type to the declared module formats
short: When packages.<key>.type of npm-manifest.json differs from the module formats its package.json declares (PKGFD-03), edit one of them.
fixes:
  - PKGFR-02.3
---

1. Run `./fhevm-npm-cli path-status <file> --json`, with the package.json the finding names. When its `status` is
   `frozen`, stop and report: R-04 governs that file.
2. When a format that `consumerTests` registers is missing from the declared formats (NR-54), edit the fields of
   the package.json that PKGFD-03 reads, so that they declare it. Otherwise, edit
   `npm-manifest.json#packages.<key>.type` to the declared formats: `esm`, `cjs` or `dual`.
