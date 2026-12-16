---
id: TOPOD-03
tag: STABLE
group: Workspace
name: Workspace manifest
short: 'The file `npm-manifest.json` at the workspace root: the source of truth of the topology, with one entry per package.'
---

## Definition

The workspace manifest is the file `npm-manifest.json` at the TOPOD-01 workspace root, and the source of truth of the
topology. Its `packages` map holds one entry per package, a directory that holds a `package.json`, keyed by its path
from the workspace root, `./<dir>`, or `.` for the root itself.

The entries give each package its kind (TOPOD-06, TOPOD-08 to TOPOD-13), its membership, its TOPOD-04 installation
root and its TOPOD-08 dev owner. No other file decides them: the `package.json` files and the `workspaces` lists follow
the manifest. Which directories have an entry is the one exception: TOPOR-01 keeps that list equal to what git sees.

## Test

The file `npm-manifest.json` in the `--root` of an `fhevm-npm` check.
