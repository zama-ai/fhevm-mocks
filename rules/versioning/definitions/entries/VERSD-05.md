---
id: VERSD-05
tag: STABLE
group: Versioning
name: Branch release line
short: The `X.Y` of the current generation; absent without `generations`, when every current generation is in `versioning.neverReleasedGenerations`, or when the others name two lines.
---

## Definition

The branch release line is the `X.Y` of the current generation: the GENED-02 live generation that
`generations.<family>.current` names in the TOPOD-03 workspace manifest. A folder `v<N>` gives `0.<N>`, a folder
`v<M>.<N>` gives `<M>.<N>`. Its release branch is `release/X.Y.x` of the TOPOD-02 repository. A line is the `X.Y` of a
version; the line of a generation is the one its folder gives.

The current generations listed in `npm-manifest.json#versioning.neverReleasedGenerations` are left out. The line is
absent when the manifest has no `generations`, when none is left, or when those left name two lines.

## Test

The header line of `./fhevm-npm-cli version list` prints it, or why it is absent.
