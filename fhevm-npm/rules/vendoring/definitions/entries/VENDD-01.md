---
id: VENDD-01
tag: STABLE
group: Vendoring
name: Vendored copy
short: 'An element of `vendored` in a workspace manifest entry: a folder `relPath` of the entry holding copies of `source`, and the `vendored[].reason` there is no dependency instead.'
---

## Definition

A vendored copy is an element of the `vendored` array of a TOPOD-03 workspace manifest entry: `relPath`, from the
entry's key, is its folder; `source` is what it copies; `reason` (`vendored[].reason`) says why the entry holds a copy
instead of a dependency on `source`, as one of three values:

- `no-package`: no package ships `source`;
- `dev-package`: the package that ships `source` is a TOPOD-13 private development package, and the entry a TOPOD-06
  published package, whose consumers npm could not install it for;
- `source-commit`: `source` must be read at `source.commit`, the commit of `source.repository` that the other pinned
  copies of its generation share (VENDR-01.5); no package version can pin that commit.

`vendored[].note`, optional, gives the details in prose. A string `source` makes it a VENDD-02 local copy, an object a
VENDD-03 pinned copy; each defines its files and their expected content.

Its copy owner is the entry, or the entry's TOPOD-08 dev owner when the entry is a TOPOD-06 published package. Its
writer is the command that `./fhevm-npm-cli list-vendored` prints after `writer`: `sync vendored --local` for a local
copy; `bump vendored <package>` for a pinned copy, the one command that moves its pin and its VENDD-04 recorded digest.
`sync vendored` rewrites the files of a pinned copy at its pin; it is not its writer.

## Test

`./fhevm-npm-cli list-vendored` prints one line per element of `vendored` in a `packages` entry of
`npm-manifest.json`, starting with `<key>/<relPath>`. Whether a path belongs to a copy is the Test of VENDD-02 and
VENDD-03.
