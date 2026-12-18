---
id: PKGFH-04
tag: DRAFT
group: package.json fields
title: Make Node load a target in its declared format
short: When Node loads a JavaScript target of main, module or exports in another format than the one declared for it, fix its build step or its nearest package.json.
fixes:
  - PKGFR-02.4
---

1. Run `./fhevm-npm-cli path-status <file> --json`, with the package.json the finding names. When its `status` is
   `frozen`, stop and report: R-04 governs that file.
2. Fix the build step that writes the target, or the `type` of the nearest package.json above the target, so that
   Node loads it in the format declared for it.
