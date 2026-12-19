---
id: LIVEI-05
tag: TODO
group: Code
title: host-contract-versions checks a hardcoded host list instead of fhevm-chains.config.json
severity: high
short: '`LIVE_HOSTS` in `host-contract-versions.ts` is hardcoded, so a newly added mainnet or testnet host is skipped.'
---

## Gap

`fhevm-npm/base/checks/host-contract-versions.ts` hardcodes `LIVE_HOSTS` instead of reading `mainnet` and `testnet`
hosts from `fhevm-chains.config.json`. Any newly added host is skipped by `LIVER-05`.

## Fix

A test fails first with an extra `mainnet` or `testnet` host in `fhevm-chains.config.json`. Then derive the checked
hosts from `fhevm-chains.config.json#networks.{mainnet,testnet}.hosts`.

Affects LIVER-05.1, LIVER-05.2.
