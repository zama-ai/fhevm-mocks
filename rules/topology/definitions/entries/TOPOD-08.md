---
id: TOPOD-08
tag: STABLE
group: Kinds
name: Dev package
aliases: [dev owner]
short: 'A private development package that owns one published package and holds its scripts, configuration and tests.'
---

## Definition

A dev package is a TOPOD-13 private development package that owns one TOPOD-06 published package, which its
`publishedRelPath` names. It holds the scripts, configuration and tests of that package, and is also called the dev
owner of that package: the dev owner of a published package is the dev package whose `publishedRelPath` is its key.

## Test

`jq -r '.packages["<key>"].kind' npm-manifest.json` prints `dev`.
