---
id: TOPOD-11
tag: STABLE
group: Kinds
name: Standalone project
short: 'An entry of the workspace manifest that installs on its own, with its own lockfile, and is no installation root.'
---

## Definition

A standalone project is an entry of the TOPOD-03 workspace manifest that installs on its own: it has its own
`package-lock.json`, runs its own install, and is no TOPOD-04 installation root.

## Test

`jq -r '.packages["<key>"].kind' npm-manifest.json` prints `standalone`.
