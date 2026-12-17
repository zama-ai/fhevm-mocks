---
id: DISTD-15
tag: STABLE
group: Declaration
name: Publish guard
short: The command that refuses to publish to npmjs.com a payload the manifest does not mark npm-published.
---

## Definition

The publish guard is the command `distribution can-publish <key> --to npm`: exit 0 when the entry is DISTD-04
npm-published, 1 otherwise. Where it runs: DISTR-06.

## Test

`./fhevm-npm-cli distribution can-publish <key> --to npm` exits 0 (planned).
