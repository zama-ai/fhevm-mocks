---
id: PAYLD-03
tag: STABLE
group: Payload contents
name: Shipped tarball
aliases: []
short: The `.tgz` archive produced by `./fhevm-npm-cli publish pack <payload>` for an npm-distributed payload.
---

## Definition

A shipped tarball is the `.tgz` archive produced by `./fhevm-npm-cli publish pack <payload>`, where `<payload>` is
the manifest key (`./…`) of a DISTD-04 npm-distributed payload.

## Test

`./fhevm-npm-cli publish render <payload>` prints the rendered `package.json` and the file list that `publish pack`
packs.
