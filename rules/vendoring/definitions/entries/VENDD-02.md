---
id: VENDD-02
tag: STABLE
group: Vendoring
name: Local copy
short: 'A vendored copy whose `source` is a folder of the workspace: the files `files` lists, each its source file after `renamed` and `rewrites`.'
---

## Definition

A local copy is a VENDD-01 vendored copy whose `source` is a string: a folder of the workspace, `./<path>` from the
TOPOD-01 workspace root. Its files are the file names that `files` lists, directly in `relPath`. Each one's expected content is the `source`
file that `renamed` maps it to, else the one of the same name, after each `rewrites` element on that file, in order,
replaces every `from` with `to`. Other files may sit in `relPath`: they are not part of the copy.

## Test

`./fhevm-npm-cli list-vendored --local` prints the copy, `local`, with its `source` and `files`. The `path-status`
`source:` line of a file of the copy is its source file, and the `path-status` `copied to:` lines of that source file
name the copy.
