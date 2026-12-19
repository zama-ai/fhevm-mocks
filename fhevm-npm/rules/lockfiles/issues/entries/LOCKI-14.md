---
id: LOCKI-14
tag: TODO
group: Code
title: check installed-optionals reads the manifest entries' lockfiles only
severity: high
short: check installed-optionals never reads the installed trees of fhevm-npm/ and the docs site.
---

## Gap

`fhevm-npm/base/checks/installed-optionals.ts:107` reads `<key>/package-lock.json` only, so the trees of `fhevm-npm/` and `foundry/forge-fhevm-std/docs-site` are never compared with their lockfiles.

## Fix

A test fails first on `fhevm-npm/` and on the docs site of an installed copy. Then the check reads every committed
lockfile whose folder has a `node_modules`.

Affects LOCKR-04.1, LOCKR-04.2.
