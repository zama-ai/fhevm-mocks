---
id: PKGFH-05
tag: DRAFT
group: package.json fields
title: Add a required field, or remove an excluded one
short: When a listed package.json lacks a field its kind requires, or holds one its kind excludes, add or remove that field.
fixes:
  - PKGFR-03.1
  - PKGFR-03.2
---

1. Run `./fhevm-npm-cli path-status <file> --json`, with the package.json the finding names. When its `status` is
   `frozen`, stop and report: R-04 governs that file.
2. Add the required field to the package.json, or remove the excluded one (PKGFR-03.4).
