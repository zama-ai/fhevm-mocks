---
id: TOPOD-06
tag: STABLE
group: Kinds
name: Published package
aliases: [published payload]
short: 'A package that leaves the workspace, through npm, a mirror repository, or both.'
---

## Definition

A published package is a package that leaves the workspace through the channels its `distribution` names: `npm`,
`mirror`, or both. With no `distribution`, the channel is `npm`. TOPOD-07 defines the published packages that npm
distributes.

## Test

`./fhevm-npm-cli path-status <dir>` prints `kind: published`.

## Examples

- ✅ `./hardhat/v2/fhevm-hardhat-template/pkg`: published, mirror-only. It never reaches npmjs.com.
- ❌ `./hardhat/v3/fhevm-hardhat-template/pkg`: it sits in a `pkg/` folder, but stays in the workspace.
