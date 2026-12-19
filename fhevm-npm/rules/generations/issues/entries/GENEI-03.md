---
id: GENEI-03
tag: TODO
group: Code
title: check generations does not see an npm alias
severity: high
short: A dependency written as an npm alias of a family package is not resolved.
---

## Gap

In `fhevm-npm/base/checks/generations.ts` `resolveTarget`, a dependency `"x": "npm:@fhevm/host-contracts-cleartext@<version>"` is looked up by its key `x`, which no family package is named, so the edge is never judged.

## Fix

A test fails first on that dependency in `hardhat/v3/e2e`. Then the check resolves the name after `npm:`.

Affects GENER-02.1, GENER-02.3.
