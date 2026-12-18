---
id: LOCKH-04
tag: DRAFT
group: Lockfiles
title: Regenerate a lockfile with an extraneous node or no packages object
short: When a committed lockfile holds an extraneous node, or is not JSON with a packages object, build it again from its package.json.
fixes:
  - LOCKR-02.1
  - LOCKR-02.3
---

1. For a consumer lockfile, run `./fhevm-npm-cli test-consumer-regenerate-package-lock <consumer>`; when the node
   stays, run it again with `--fresh`. For any other lockfile, delete the `node_modules` and the lockfile of its
   holder, then run `npm install` there (LOCKI-20).
2. Deleting the lockfile, or `--fresh`, picks every version again: review the whole diff.
