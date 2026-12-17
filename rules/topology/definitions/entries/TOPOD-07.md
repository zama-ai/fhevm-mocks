---
id: TOPOD-07
tag: STABLE
group: Kinds
name: npm-distributed package
aliases:
  - npm-distributed payload
short: 'A published package that npm distributes: its `distribution` names `npm`, or is omitted.'
---

## Definition

An npm-distributed package is a TOPOD-06 published package whose `distribution` includes `npm`, or is omitted. A
`mirror` block does not change it.

## Test

`jq -r '.packages["<key>"] | select(.kind == "published") | (.distribution // ["npm"]) | index("npm") != null'
npm-manifest.json` prints `true`.

## Examples

- ❌ `./hardhat/v2/fhevm-hardhat-template/pkg`: its `distribution` is `["mirror"]`.
