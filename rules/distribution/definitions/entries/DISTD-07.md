---
id: DISTD-07
tag: STABLE
group: Destinations
name: Compared file
short: 'A file that a comparison between a Git destination and a render reads: neither generated at render time nor destination-only.'
---

## Definition

A compared file of a `git` DISTD-02 destination is a file of its DISTD-06 render, or of a commit of the destination,
that is neither generated at render time (the lockfile of `rendered`) nor a DISTD-13 destination-only file. A
destination commit equals a render when their compared files are equal.

## Test

`./fhevm-npm-cli check distribution git <key> -v` lists them, and `check distribution git-sync <key> -v` for `two-way`
(planned).
