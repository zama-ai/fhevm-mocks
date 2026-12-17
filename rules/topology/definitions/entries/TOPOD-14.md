---
id: TOPOD-14
tag: STABLE
group: Workspace
name: Discovered set
short: The package folders that git sees under the workspace root, which the workspace manifest must key one by one.
---

## Definition

The discovered set of a TOPOD-01 workspace root holds the folder of every `package.json` that git lists under it,
tracked or untracked and not ignored, that exists on disk, minus those inside a folder of `inventory.exclude` or
inside the validator's folder, plus the `package.json` of each `standalone` entry, even if ignored, unless it is
inside an excluded folder. Each folder is written as a TOPOD-03 key.

## Test

`./fhevm-npm-cli list-packages --discovered --root <dir>` prints the set, one key per line.

## Examples

- ✅ `./hardhat/v3/plugin/test-consumer/esm`: a TOPOD-11 standalone project.
- ❌ `./foundry/forge-fhevm-std/docs-site`: it holds a `package.json`, but it is in `inventory.exclude`.
  `./fhevm-npm-cli path-status <dir>` prints `status: outside-manifest` and the reason.
- ❌ `./fhevm-npm`: it holds a `package.json`, but it is the validator's folder. `path-status` prints the same.
