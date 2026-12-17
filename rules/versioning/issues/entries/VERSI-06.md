---
id: VERSI-06
tag: TODO
group: Code
title: version apply rewrites a previous generation's package
short: version apply writes a changed central version into a package of a previous generation instead of refusing.
---

## Gap

VERSR-02 says `version apply` refuses to change the derived versions of a package of a previous generation
(`generations.<family>.previous.path`), whose files are a frozen copy (R-04). `planDerivedWrites`
(`fhevm-npm/base/version-apply.ts`) plans the writes of every package with a central version, that one included.

## Fix

A test with a changed `versions.json` value for a package inside `generations.<family>.previous.path` fails first.
Then `version apply` refuses the change, naming the package and saying to set its `versions.json` value to its
`package.json` version.

Affects VERSR-02.
