---
id: GENEI-07
tag: TODO
group: Code
title: check cleartext-config does not see a face of a generation no longer listed
severity: high
short: A cleartext face left for a generation that `appliesTo.generations` no longer lists is not compared.
---

## Gap

`check cleartext-config` renders the faces of the listed generations only, so a file such as `common-vendored/src/cleartext-config-<old>.ts` left behind is never seen.

## Fix

A test fails first on such a file. Then the check reports every file at a cleartext face path of a generation that is not listed.

Affects GENER-04.1.
