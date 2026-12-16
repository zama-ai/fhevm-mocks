---
id: TOPOD-03
tag: STABLE
group: Workspace
name: Workspace manifest
short: 'The file `npm-manifest.json` at the workspace root, whose `packages` map gives each inventoried directory its entry.'
---

## Definition

The workspace manifest is the file `npm-manifest.json` at the TOPOD-01 workspace root. Its `packages` map holds the
entries. A package is a directory that holds a `package.json`; the key of its entry is that directory from the workspace
root, written `./<dir>`, or `.` for the workspace root itself. The value gives the package its kind (TOPOD-06, TOPOD-08
to TOPOD-13). Which directories have an entry is TOPOR-01.

## Test

The file `npm-manifest.json` in the `--root` of an `fhevm-npm` check.
