---
id: TOPOD-04
tag: STABLE
group: Workspace
name: Installation root
short: 'An entry of kind `workspace-root`: the directory where `npm install` runs once for the members its `workspaces` lists.'
---

## Definition

An installation root is an entry of the TOPOD-03 workspace manifest of kind `workspace-root`. `npm install` runs there
once for the TOPOD-05 members its `workspaces` lists, and its `package-lock.json` locks them. The kind decides: a
directory with `workspaces` and a lockfile but another kind is no installation root.

## Test

`jq -r '.packages | to_entries[] | select(.value.kind == "workspace-root") | .key' npm-manifest.json` lists the
installation roots: today `.`, `./hardhat/v2` and `./hardhat/v3`.

## Examples

- ❌ A TOPOD-11 standalone project, such as
  `./hardhat/v3/plugin/test-consumer/esm`. It has its own `package-lock.json`, but its kind is `standalone`.
- ❌ `fhevm-npm/`. It has its own `package-lock.json`, but no entry in the workspace manifest.
