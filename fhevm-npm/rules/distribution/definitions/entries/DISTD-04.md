---
id: DISTD-04
tag: STABLE
group: Declaration
name: npm-distributed package
aliases:
  - npm-distributed payload
  - npm-published entry
short: 'A distribution entry whose `distribution` has the key `npm`: npm-published with `release: here`, not npm-published with `none`.'
---

## Definition

An npm-distributed package is a DISTD-01 distribution entry whose `distribution` has the key `npm`. By
`npm.release`, it is:

- **npm-published**, `here`: npmjs.com holds every release from DISTD-08 `npm.since`; this branch's release process
  publishes it;
- **not npm-published**, `none`: this branch does not publish it to npmjs.com; it still has VERSD-04 releases.

An npm-published entry is one whose `npm.release` is `here`. "This branch" is the release branch of the VERSD-05 line of
the manifest's commit; a topic branch declares what that release branch will publish once merged. The rules on npm
packages (NR-48, NR-52 to NR-54, NR-63) apply to both.

## Test

`./fhevm-npm-cli version list` prints, in the `distribution` column of its key, `npm` or `npm+…` (npm-published) or
`npm:none`.

## Examples

- ✅ `./hardhat/v2/plugin/pkg`: an npm-distributed package, not npm-published.
- ❌ `./hardhat/v3/fhevm-hardhat-template/pkg`: no `npm` key, a DISTD-05 Git-only entry.
