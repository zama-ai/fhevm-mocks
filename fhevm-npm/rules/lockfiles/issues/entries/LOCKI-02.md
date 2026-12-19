---
id: LOCKI-02
tag: TODO
group: Code
title: path-status names npm install as the writer of a consumer lockfile
severity: medium
short: 'The path-status `reason:` line of a consumer lockfile names the write LOCKR-01.3 forbids and marks the LOCKR-02.2 hand fix do-not-edit.'
---

## Gap

`fhevm-npm/base/path-status.ts:187-190`: the `reason:` of a consumer lockfile says to run `npm install` in its holder, and its status is `do-not-edit`, against the hand fix LOCKR-01.3 allows. `rules/topology/README.md` tells agents to follow that line.

## Fix

With TOPO Doc's release of `fhevm-npm/base/path-status.ts`: a test fails first, then the `reason:` of a consumer
lockfile names `./fhevm-npm-cli test-consumer-regenerate-package-lock <consumer>`, and that of a lockfile LOCKR-01.2
forbids says to delete it.

Affects LOCKR-01.3.
