---
id: TOPOD-02
tag: STABLE
group: Workspace
name: Repository root
short: 'The top folder of the git repository that holds the workspace root.'
---

## Definition

The repository root is the top folder of the git repository that holds the TOPOD-01 workspace root. It is the workspace
root, or a folder above it.

## Test

`git -C <workspace root> rev-parse --show-toplevel` prints it.
