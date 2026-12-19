---
id: TOPOI-17
tag: TODO
group: Code
title: The package name match has no rule
short: check names keeps NR-09 only to stay runnable; its package-name finding has no rule.
---

## Gap

The `package-name` finding of `check names` (`fhevm-npm/base/checks/package-names.ts:19-27`: the `name` of a
`package.json` equals the `name` of its manifest entry) has no rule in any book. The command keeps NR-09 in its list
(`fhevm-npm/enforced-rules.ts:15`) only to stay runnable, since a command with no rule is refused.

## Fix

Add a TOPOR-04 sub-rule for the name match, listed for `check names`. Then `check names` drops NR-09, and DISTR-05 owns
the `private` clause alone.

Affects TOPOR-04.
