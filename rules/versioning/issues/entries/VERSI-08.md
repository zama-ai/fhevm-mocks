---
id: VERSI-08
tag: TODO
group: Code
title: version apply writes a previous generation's package.json
short: version apply rewrites a previous generation's package.json when its committed central version differs, and refuses the edit that fixes it.
---

## Gap

VERSR-02 says that in a previous generation (`npm-manifest.json#generations.<family>.previous.path`) the
`versions.json` value is set to the `package.json` version and that `version apply` does not change the package.
`planDerivedWrites` (`fhevm-npm/base/version-apply.ts`) plans the writes of every package with a central version, that
one included: on a clean tree whose committed value differs, `version apply` rewrites its `package.json`. And
`refusePreviousGeneration` refuses every changed value under that folder, the one that sets it back to the
`package.json` version included.

## Fix

Two tests fail first: a committed differing value makes `version apply` plan a write in the previous generation; an
edit that sets the value back to the `package.json` version is refused. Then `version apply` never plans a write
inside a previous generation, accepts that edit, and the VERSR-02.1 finding on such a package names that edit, not
`version apply`.

Affects VERSR-02.
