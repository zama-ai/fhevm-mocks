---
id: DEPLI-04
tag: TODO
group: Code
title: Upgrade and hotfix defining transaction is not verified as ACLOwner.upgrade
severity: critical
short: The deployment check accepts any journal transaction between `first` and `last` as `defining` for an upgrade or hotfix.
---

## Gap

The deployment check verifies `first.block <= defining.block <= last.block` but never verifies that `defining` is the
journal's `ACLOwner.upgrade` transaction.

## Fix

A test fails first when an upgrade or hotfix `event.json` names a non-`ACLOwner.upgrade` journal transaction as
`defining`. Then verify the transaction in `fhevm-npm/base/checks/deployments.ts`.

Affects DEPLR-02.3.
