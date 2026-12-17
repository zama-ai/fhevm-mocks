---
id: VERSI-12
tag: TODO
group: Code
title: version apply drops the release guard without a word when the tags are not fetched
short: Without the tags, version apply judges no central version against the releases and does not say so.
---

## Gap

VERSR-04 says `version apply` refuses a central version below a release when the tags are fetched.
`refuseBelowRelease` (`fhevm-npm/base/version-apply.ts`) returns without a word when they are not;
X-VERSR-04-DEPRECATED planned a warning.

## Fix

A test without a `v*` tag fails first: it expects the reason on stderr. Then `version apply` prints why it did not
judge the releases.

Affects VERSR-04.
