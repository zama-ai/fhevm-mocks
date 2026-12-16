---
id: TOPOD-13
tag: STABLE
group: Kinds
name: Private development package
short: 'A member of an installation root that never leaves the workspace: a dev package, a shared helper or an internal consumer.'
---

## Definition

A private development package is a member of a TOPOD-04 installation root that never leaves the workspace. It is a
TOPOD-08 dev package, a TOPOD-09 shared helper or a TOPOD-10 internal consumer.

## Test

`jq -r '.packages["<key>"].kind' npm-manifest.json` prints `dev`, `shared-helper` or `internal-consumer`.
