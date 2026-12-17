---
id: DISTD-04
tag: STABLE
group: Declaration
name: npm-distributed package
aliases:
  - npm-distributed payload
short: 'A distribution entry whose `distribution` has the key `npm`: npm-published with `release: here`, not released with `none`.'
---

## Definition

An npm-distributed package is a DISTD-01 distribution entry whose `distribution` has the key `npm`. By
`npm.release`, it is:

- **npm-published**, `here`: npmjs.com holds every release from DISTD-08 `npm.since`; this branch's release process
  publishes it;
- **not released**, `none`: this branch does not publish it.

## Test

`./fhevm-npm-cli path-status <key>` prints `npm: here` or `npm: none` (planned).

## Examples

- ✅ `./hardhat/v2/plugin/pkg`: an npm-distributed package, not released.
- ❌ `./hardhat/v3/fhevm-hardhat-template/pkg`: no `npm` key, a DISTD-05 Git-only entry.
