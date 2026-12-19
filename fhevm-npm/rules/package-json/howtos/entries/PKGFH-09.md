---
id: PKGFH-09
tag: DRAFT
group: package.json fields
title: Match @types/node to engines.node
short: When engines.node is out of form, or a @types/node spec has another major, change the spec, or both when the supported Node changes.
fixes:
  - PKGFR-05.1
  - PKGFR-05.2
---

1. Run `./fhevm-npm-cli path-status <file> --json`, with the package.json the finding names. When its `status` is
   `frozen`, stop and report: R-04 governs that file.
2. When `engines.node` is out of form, write it as `>=<N>`, `>=<N>.<M>` or `>=<N>.<M>.<P>`.
3. Change each `@types/node` spec to the major of `engines.node`; when the supported Node changes, change both.
