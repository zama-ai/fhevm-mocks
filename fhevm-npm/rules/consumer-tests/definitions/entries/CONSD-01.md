---
id: CONSD-01
tag: STABLE
group: Consumer tests
name: Registered consumer
aliases: []
short: A manifest package listed under `npm-manifest.json#consumerTests` of an npm-distributed payload.
---

## Definition

A registered consumer is a TOPOD-03 manifest entry listed in `consumerTests.<format>[]` of a DISTD-04 npm-distributed
payload. `consumerTests` is the sole registry: an unlisted folder or `file:` dependency registers nothing.

## Test

`./fhevm-npm-cli test-consumer --list` prints every registered consumer.
