---
id: LIVEI-04
tag: TODO
group: Code
title: FHETestFixtures.sol parity is not decided by check --rule LIVER-03
severity: high
short: '`make check-fhetest-fixtures` checks `FHETestFixtures.sol` against `fhetest-deployments.json`, outside `fhevm-npm`.'
---

## Gap

`decideLiver03` checks `fhetest-deployments.json`, `fhevm-chains.config.json`, and `ALL_TESTS.json`, but does not
compare `foundry/forge-fhevm-std/test/shared/FHETestFixtures.sol` against `fhetest-deployments.json` (which
`make check-fhetest-fixtures` runs via `foundry/forge-fhevm-std/internal/cli/generateFheTestFixtures.ts --check`).

## Fix

A test fails first when `FHETestFixtures.sol` drifts from `fhetest-deployments.json`. Then check `FHETestFixtures.sol`
inside `decideLiver03` under `LIVER-03.4`.

Affects LIVER-03.4.
