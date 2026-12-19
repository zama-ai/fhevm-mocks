---
id: PKGFD-01
tag: STABLE
group: package.json fields
name: Listed package.json
short: The `package.json` in the folder of a key that `list-packages` prints with its kind, in this repository; never the validator's, a build output's, or a render's.
---

## Definition

A listed package.json is the file `package.json` in the folder of a key of `npm-manifest.json#packages` (TOPOD-03
workspace manifest), as the working tree holds it: `./package.json` for the key `.`, `<key>/package.json` for any
other. The file of a TOPOD-12 non-package is one, and so is the file of a key of the previous generation (R-04). A
`package.json` that no key names is none, wherever it lies under the workspace root; so is the `package.json` of a
DISTD-06 render.

## Test

`./fhevm-npm-cli list-packages` prints the key of its folder in the first column, with its kind.

## Examples

- ✅ The `package.json` of the key `<current>/pkg/ts`, where `<current>` is
  `generations.host-contracts-cleartext.current`: kind `non-package`.
- ❌ `fhevm-npm/package.json`: the validator; no key (TOPOR-01.1).
- ❌ `<current>/pkg/ts/_cjs/package.json`: a build output, below a key but not at one.
- ❌ The `package.json` that `publish pack` writes into a tarball: a DISTD-06 render.
