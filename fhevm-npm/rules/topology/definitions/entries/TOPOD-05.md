---
id: TOPOD-05
tag: STABLE
group: Workspace
name: Member
short: 'An entry of the workspace manifest with `member: true`; its `memberOf` names its installation root.'
---

## Definition

A member is an entry of the TOPOD-03 workspace manifest with `member: true`. Its `memberOf` names its TOPOD-04
installation root, an entry of kind `workspace-root`, and is omitted when that root is `.`.

## Test

`jq -r '.packages["<key>"] | select(.member == true) | .memberOf // "."' npm-manifest.json` prints its installation
root; nothing when `<key>` is no member.
