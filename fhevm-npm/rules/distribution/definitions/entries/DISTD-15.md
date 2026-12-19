---
id: DISTD-15
tag: STABLE
group: Declaration
name: Publish guard
short: The check that refuses to publish a payload to a destination the manifest does not give it.
---

## Definition

The publish guard is the check `distribution can-publish <key> --to <destination>`. With `--to npm`: exit 0 when the
entry is DISTD-04 npm-published, 1 otherwise. With `--to git` or `--to soldeer`: exit 0 when the entry's DISTD-01
distribution names that destination, 1 otherwise. With `--ref <ref>`, it also exits 1 unless the ref is the VERSD-05
release branch. Where it must run: DISTR-06 for npm and Soldeer; the mirror engine runs it with `--to git` before any
step.

## Test

`./fhevm-npm-cli distribution can-publish <key> --to npm` exits 0 on an npm-published key, 1 on
`./hardhat/v2/plugin/pkg`. `--to git` exits 0 on `./hardhat/v3/fhevm-hardhat-template/pkg`; `--to soldeer` exits 1 on
it.
