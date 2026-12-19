---
id: CONSD-03
tag: STABLE
group: Consumer tests
name: Declaration probe
aliases: []
short: The `tsc --traceResolution` check that `test-consumer` runs under `nodenext` on a one-line import of an installed npm-distributed payload.
---

## Definition

The declaration probe is the `tsc --traceResolution` invocation that `test-consumer` runs under `nodenext` (`.cts` for
CJS, `.mts` for ESM) on a one-line import of an installed DISTD-04 npm-distributed payload.

## Test

`./fhevm-npm-cli test-consumer <selector> --run --ci -vv` (with `<selector>` from
`./fhevm-npm-cli test-consumer --list`) logs each declaration probe it runs.
