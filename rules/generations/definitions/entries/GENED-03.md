---
id: GENED-03
tag: EVOLVING
group: Generations
name: Cleartext face
aliases: []
short: A file that `generate cleartext-config` writes from `cleartext-config.json`.
---

## Definition

A cleartext face is a file that `./fhevm-npm-cli generate cleartext-config` writes from `cleartext-config.json`, for a
generation that `appliesTo.generations` lists or for the docs of a package.

## Test

`./fhevm-npm-cli check cleartext-config -vv` prints one line for each cleartext face.
