---
id: CONSD-02
tag: STABLE
group: Consumer tests
name: Isolated consumer run
aliases: []
short: Executing a registered consumer via `./fhevm-npm-cli test-consumer`.
---

## Definition

An isolated consumer run is the installation and execution of a CONSD-01 registered consumer performed by
`./fhevm-npm-cli test-consumer`.

## Test

`./fhevm-npm-cli test-consumer <selector> --run --ci -vv` (with `<selector>` from
`./fhevm-npm-cli test-consumer --list`) prints the temporary directory, install step, and test execution.
