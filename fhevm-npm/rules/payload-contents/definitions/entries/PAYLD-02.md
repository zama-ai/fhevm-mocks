---
id: PAYLD-02
tag: STABLE
group: Payload contents
name: Packaging linter gate
aliases: []
short: 'The `check:publint` script on a dev owner that lints its built npm-distributed payload.'
---

## Definition

The packaging linter gate is the `check:publint` script declared on the TOPOD-08 dev owner of a DISTD-04
npm-distributed payload to lint the built payload's metadata and type declarations.

## Test

`./fhevm-npm-cli check scripts -vv` lists each dev owner whose `check:publint` script it inspects.
