---
id: PKGFH-07
tag: DRAFT
group: package.json fields
title: Sort the keys of the listed package.json files
short: When the top-level keys or the scripts of a listed package.json are out of order, sort every listed package.json.
fixes:
  - PKGFR-04.1
  - PKGFR-04.2
---

1. Run `./fhevm-npm-cli check package-json --sort`. It writes every listed package.json, those of the previous
   generation included (PKGFI-12).
2. For each file that step 1 prints as sorted, run `./fhevm-npm-cli path-status <file> --json`. When its `status` is
   `frozen`, restore it with `git restore <file>` and report it: R-04 governs that file.
