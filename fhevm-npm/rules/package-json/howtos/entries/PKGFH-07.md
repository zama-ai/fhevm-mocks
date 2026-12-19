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

1. Run `./fhevm-npm-cli sync package-json`. It sorts every editable listed package.json and refuses any file under a
   frozen previous generation (R-04, GENER-03).
2. If it reports a frozen previous-generation file, report it instead of editing it in place: R-04 governs that file.
