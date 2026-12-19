---
id: TOOLI-10
tag: TODO
group: Tooling
title: inspectTestPorts does not scan Makefile, scripts/, or non-generation package tests
severity: medium
short: TOOLR-06 (`inspectTestPorts`) scans only live-generation `test/**/*.ts` files and `foundry/forge-fhevm-std/package.json` scripts.
---

## Gap

`inspectTestPorts` in `fhevm-npm/base/checks/test-ports.ts` does not scan `Makefile`, `scripts/`, or test files of
packages outside GENED-02 live generations. A local node started on an unallocated port in those locations passes
`TOOLR-06`.

Affects TOOLR-06.
