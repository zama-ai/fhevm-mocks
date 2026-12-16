---
id: TOPOD-12
tag: STABLE
group: Kinds
name: Non-package
short: 'A `package.json` with no name, that sets metadata for its directory inside another package.'
---

## Definition

A non-package is a `package.json` with no `name` that sets metadata, such as `type`, for its directory inside another
package. Nothing installs it.

## Test

`jq -r '.packages["<key>"].kind' npm-manifest.json` prints `non-package`.
