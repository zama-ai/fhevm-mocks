---
id: PKGFH-01
tag: DRAFT
group: package.json fields
title: Fix an entry point target
short: When an entry point names a target that is missing or out of form, correct the field, or the build step that writes the target.
fixes:
  - PKGFR-01.1
  - PKGFR-01.2
  - PKGFR-01.3
---

1. Run `./fhevm-npm-cli path-status <file> --json`, with the package.json the finding names. When its `status` is
   `frozen`, stop and report: R-04 governs that file.
2. When the target is wrong, correct the field of the entry point. When the target is build output that the build
   does not write, correct the build step that writes it (PKGFR-01.4).
