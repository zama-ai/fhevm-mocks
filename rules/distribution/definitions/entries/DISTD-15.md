---
id: DISTD-15
tag: STABLE
group: Declaration
name: Publish guard
short: The check that refuses to publish to npmjs.com a payload the manifest does not mark npm-published.
---

## Definition

The publish guard is a check that exits 0 when the entry is DISTD-04 npm-published, 1 otherwise; its command will be
`distribution can-publish <key> --to npm` (DISTI-04). No job runs one today. Where it must run: DISTR-06.

## Test

`./fhevm-npm-cli distribution can-publish <key> --to npm` exits 0 on an npm-published key, 1 on
`./hardhat/v2/plugin/pkg` (planned).
