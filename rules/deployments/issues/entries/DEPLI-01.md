---
id: DEPLI-01
tag: TODO
group: Code
title: Nested .git and off-root forge scratch pass check deployments
severity: high
short: '`deployments.ts` checks `.git` only at the record root and forge scratch only directly under `outDir`.'
---

## Gap

`inspectFolder` in `fhevm-npm/base/checks/deployments.ts` checks for `.git` only at the record root and for forge
scratch only directly under `outDir`. Nested `.git` folders or scratch one level off (such as `<record>/cache/` or
`<record>/<outDir>/sub/broadcast/`) pass.

## Fix

A test fails first on nested `.git` and off-root scratch. Then walk the full record tree in `inspectFolder`.

Affects DEPLR-02.1.
