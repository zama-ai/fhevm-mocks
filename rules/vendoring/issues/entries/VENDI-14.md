---
id: VENDI-14
tag: TODO
group: Code
title: No check reads the tags of deployedFromOlder
short: Nothing checks that the tag of a deployedFromOlder element names its commit.
---

## Gap

`bump vendored <key> --tag <tag> --check` checks that the `source` tag names its commit, for one key at a time
(`base/bump-vendored.ts:235`). Nothing checks the `tag` of a `deployedFromOlder` element.

## Fix

A mutant manifest whose `deployedFromOlder` tag names another commit fails first; then the check resolves each tag
upstream.

Affects VENDR-03.4.
