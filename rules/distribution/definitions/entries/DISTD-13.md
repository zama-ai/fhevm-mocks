---
id: DISTD-13
tag: STABLE
group: Git mirror
name: Destination-only file
short: 'A file of a two-way Git destination that matches `git.destinationOnly`: the destination owns it, the payload never holds it.'
---

## Definition

A destination-only file is a file of a `two-way` DISTD-10 destination that matches a glob of `git.destinationOnly`,
relative to the destination's root. It is not a DISTD-07 compared file.

## Test

`./fhevm-npm-cli check distribution git-sync <key> -v` lists them (planned).
