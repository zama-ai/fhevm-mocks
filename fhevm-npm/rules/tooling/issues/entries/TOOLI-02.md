---
id: TOOLI-02
tag: TODO
group: Tooling
title: inspectTscMode misses valued flags, extends inheritance, and non-package scripts
severity: high
short: TOOLR-01.2 (`inspectTscMode`) skips bare `tsc` with valued flags, ignores `extends` inheritance, and only reads inventoried `package.json` scripts.
---

## Gap

`fhevm-npm/base/checks/tsc-mode.ts` lets three violations pass:

1. Bare `tsc` with a valued flag (e.g. `tsc --noEmit --pretty false`): the positional value causes the parser to skip
   the invocation.
2. Solution-style detection reads the raw target file without resolving `extends` inheritance (an inherited `"files": []`
   is missed).
3. Path-qualified binaries (`./node_modules/.bin/tsc`) and `tsc` invocations outside inventoried `package.json` scripts
   (`Makefile`, shell scripts, `fhevm-npm/package.json`) are not scanned.

Affects TOOLR-01.
