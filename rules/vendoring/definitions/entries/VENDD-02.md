---
id: VENDD-02
tag: STABLE
group: Vendoring
name: Local copy
short: 'A vendored copy whose `source` is a folder of the workspace: the files `files` lists, each its source file after `renamed` and `rewrites`.'
---

## Definition

A local copy is a VENDD-01 vendored copy whose `source` is a string: a folder of the workspace, `./<path>` from the
TOPOD-01 workspace root. Its files are those of `files`, in `relPath`. Each one's expected content is the `source`
file that `renamed` maps it to, else the one of the same name, after each `rewrites` element on that file, in order,
replaces every `from` with `to`.

## Test

`./fhevm-npm-cli path-status <file>` prints `reason: <file> is a copy of <source>/<name>`.
