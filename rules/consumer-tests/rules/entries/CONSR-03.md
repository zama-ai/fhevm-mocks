---
id: CONSR-03
tag: GAP
group: Consumer tests
short: Consumer tests resolve each linked payload by package name in every exposed module format, trace declarations under `nodenext`, and keep a dedicated `node10` declaration trace for Hardhat v2.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - CONSI-04
---

## Rule

Terms: DISTD-04 npm-distributed payload, CONSD-02 isolated consumer run, CONSD-03 declaration probe.

Scope: every CONSD-02 isolated consumer run in `{param:root}`, plus the Hardhat v2 plugin when present.

**CONSR-03.1** For each linked DISTD-04 npm-distributed payload declaring a root entry point, `test-consumer` resolves
the package by name (`require.resolve` for CJS, `import.meta.resolve` for ESM) in each format the consumer uses and
the payload exposes, asserting the resolved file lies inside the installed package and is declared by its
`package.json`.

**CONSR-03.2** When `typescript` is installed in the consumer, for each linked DISTD-04 npm-distributed payload
declaring a root entry point and types, `test-consumer` runs the CONSD-03 declaration probe and asserts that a
declared declaration file resolves and no `.ts` file resolves from the workspace checkout.

**CONSR-03.3** While `hardhat/v2/plugin` exists, `hardhat/v2/plugin/test/node10-cjs-resolution.test.ts` exists and
traces declaration resolution under `node10` (`traceResolution`).
