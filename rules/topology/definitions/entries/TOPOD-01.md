---
id: TOPOD-01
tag: STABLE
group: Workspace
name: Workspace root
short: 'The directory that holds `npm-manifest.json`: the `--root` of an `fhevm-npm` check.'
---

## Definition

The workspace root is the directory that holds `npm-manifest.json`. It is the `--root` of an `fhevm-npm` check, and it
can sit below the root of its git repository.

## Test

`ls <dir>/npm-manifest.json` succeeds.

## Examples

- ❌ `./hardhat/v2`: an installation root, with kind `workspace-root`, but it holds no `npm-manifest.json`.
