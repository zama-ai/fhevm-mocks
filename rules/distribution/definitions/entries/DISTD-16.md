---
id: DISTD-16
tag: STABLE
group: Git mirror
name: Mirror commit
short: 'The commit the mirror builds for a release: its tree the Git render, its parent base or the head of the line it joins.'
---

## Definition

The mirror is the `mirror` command, the only writer of a `git` DISTD-02 destination from this repository; a push is
its write of one VERSD-04 release. The mirror commit of a release is the commit it builds:

- its tree: the DISTD-06 `git` render, plus, with `two-way`, the DISTD-13 destination-only files of its parent;
- its parent: `git.sync.base` with `two-way`, else the head of the DISTD-09 line it joins; none only on a branch the
  mirror creates.

The same release on the same parent gives the same DISTD-07 compared files.

## Test

`./fhevm-npm-cli mirror build <key> <tag>` prints the mirror commit; run twice, it lists the same compared files
(planned).
