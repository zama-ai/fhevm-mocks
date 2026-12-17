---
id: VERSD-04
tag: STABLE
group: Versioning
name: Release
short: "A version `X.Y.Z`, no prerelease part, of a package: the tag `vX.Y.Z` of this repository exists and the package's `package.json` says `X.Y.Z` at it."
---

## Definition

A release of a package with a VERSD-01 central version, one of a previous generation included, is a version `X.Y.Z`,
with no prerelease part, such that the TOPOD-02 repository has a tag `vX.Y.Z` (VERSR-04 says which ones it reads) at
which the package's `package.json` says `"version": "X.Y.Z"`. The path of that `package.json` is the package's key under
the workspace root's prefix in the repository (`git rev-parse --show-prefix`). Its release commit is the commit of the
tag.

A release is the tag, whatever its destinations received, and whether or not `HEAD` reaches it.

## Test

`./fhevm-npm-cli version releases <key>` prints each release of the package, lowest first: its version, its tag, its
release commit, and whether `HEAD` reaches it. It exits 2 when the tags cannot be read (no git, a shallow clone, no `v*`
tag).
