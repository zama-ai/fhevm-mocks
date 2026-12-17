---
id: VERSD-03
tag: STABLE
group: Versioning
name: Rendered range
short: 'For a payload at central version `V`: `~V`, or exactly `V` when `V` is a prerelease.'
---

## Definition

The rendered range of a payload at VERSD-01 central version `V` is `~V`, or `V` exactly when `V` has a prerelease
part. It is the range a rendered `package.json` gives a dependency on that payload.

## Test

`./fhevm-npm-cli publish render <key>` shows, in its diff, the rendered range of each payload the `package.json` of
`<key>` links to.
