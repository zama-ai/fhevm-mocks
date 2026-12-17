---
id: VERSI-07
tag: TODO
group: Code
title: version apply accepts a central version below a release
short: version apply refuses a central version below the one at HEAD, not below a release, and --allow-downgrade lifts it.
---

## Gap

VERSR-04 says `version apply` refuses a central version below the highest VERSD-04 release on its line, and that
`--allow-downgrade` does not lift that refusal. `centralDiffAgainstHead` (`fhevm-npm/base/version-apply.ts`) compares
the new value with the one at `HEAD` only, and `--allow-downgrade` waives that comparison; no release is read.

## Fix

A test in a tagged repository, a central version lowered below a release with `--allow-downgrade`, fails first. Then
`version apply` reads the releases as `check --rule VERSR-04` does (`fhevm-npm/base/releases.ts`) and refuses, whatever
the flag.

Affects VERSR-04.
