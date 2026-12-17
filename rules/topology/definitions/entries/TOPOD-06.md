---
id: TOPOD-06
tag: STABLE
group: Kinds
name: Published package
aliases:
  - published payload
short: 'A package of `kind: published`: it may leave the workspace; whether and where, DISTD-01.'
---

## Definition

A published package is a package of `kind: published`: it may leave the workspace. Whether and where: DISTD-01.

## Test

`./fhevm-npm-cli path-status <dir>` prints `kind: published`.

## Examples

- ✅ `./hardhat/v2/plugin/pkg`: `kind: published`, though this branch does not publish it to npmjs.com.
- ❌ `./hardhat/v2/fhevm-hardhat-template/pkg`: it sits in a `pkg/` folder, but it is `internal-consumer`.
