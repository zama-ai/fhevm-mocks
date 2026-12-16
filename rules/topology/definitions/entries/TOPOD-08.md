---
id: TOPOD-08
tag: STABLE
group: Kinds
name: Dev package
aliases: [dev owner]
short: 'A private development package that owns one published package and holds its scripts, configuration and tests.'
---

## Definition

A dev package, also called the dev owner, is a TOPOD-13 private development package that owns one TOPOD-06 published
package: the one its `publishedRelPath` names. It holds the scripts, configuration and tests of that package.

## Test

`./fhevm-npm-cli path-status <dir>` prints `kind: dev`.
