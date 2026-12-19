---
id: TOPOH-04
tag: DRAFT
group: Packages
title: Declare a generated file
short: When a generator writes a new file with a generated banner, declare it in the `generated` of its entry.
fixes:
  - TOPOR-01.5
---

1. Add an element to `generated` of its entry in `npm-manifest.json`: `relPath`, the path of the file, and `by`, the
   command that writes it.
