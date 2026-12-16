---
id: TOPOD-10
tag: STABLE
group: Kinds
name: Internal consumer
short: 'A private development package that owns no published package and that no package imports: an end-to-end suite, a template, or its tooling.'
---

## Definition

An internal consumer is a TOPOD-13 private development package that owns no published package and that no other package
imports. It uses packages of the workspace, as an end-to-end suite or a template does, or wraps one that does.

## Test

`jq -r '.packages["<key>"].kind' npm-manifest.json` prints `internal-consumer`.
