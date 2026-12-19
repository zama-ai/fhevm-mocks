---
id: LOCKI-12
tag: TODO
group: Code
title: 'Any node of the name satisfies a file: dependency'
severity: high
short: check consumer-lockfiles accepts any node of the dependency's name, wherever it sits, not the node npm uses for the depender.
---

## Gap

`fhevm-npm/base/checks/consumer-lockfiles.ts:109` takes every node of the name as a candidate, so a correct node passes the check while a nested node, the one npm uses for the depender, resolves to the previous generation.

## Fix

A test fails first with a nested node of the host contracts at the previous generation under the plugin's node, in a
copy of the real tree. Then the check reads the nearest `node_modules/<package>` walking up from the depender's node
key.

Affects LOCKR-03.2.
