---
id: VERSD-05
tag: STABLE
group: Versioning
name: Branch release line
short: The D-02 version `X.Y` of the current generation (`generations.<family>.current`); absent when there is none or it will never be released.
---

## Definition

The branch release line is the D-02 version, `X.Y`, of the current generation: the ND-02 live generation that
`generations.<family>.current` names in the TOPOD-03 workspace manifest. A folder `v<N>` gives `0.<N>`, a folder
`v<M>.<N>` gives `<M>.<N>`.

It is absent when the manifest has no `generations`, when the current generations name two lines, or when the
current generation will never be released (`NEVER_RELEASED_GENERATIONS`, `fhevm-npm/base/generation-names.ts`).

## Test

`./fhevm-npm-cli version list` (planned header line) prints it, or why it is absent.
