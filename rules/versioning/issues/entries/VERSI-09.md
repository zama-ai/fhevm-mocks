---
id: VERSI-09
tag: TODO
group: Code
title: version apply judges only the changed central versions against the releases
short: version apply refuses a central version below a release only when that value is the one being changed.
---

## Gap

VERSR-04 says `version apply` refuses to apply a central version below a release. `refuseBelowRelease`
(`fhevm-npm/base/version-apply.ts`) reads only the values that differ from `HEAD`: a committed value below a release
is applied without a refusal.

## Fix

A test in a tagged repository, with a committed value below a release, fails first. Then, with the tags fetched,
`version apply` judges every central version outside a previous generation against its releases.

Affects VERSR-04.
