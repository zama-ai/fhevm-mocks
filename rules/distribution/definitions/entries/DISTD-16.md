---
id: DISTD-16
tag: STABLE
group: Git mirror
name: Mirror commit
short: 'The commit the mirror builds for a release: its tree the Git render, its parent `git.sync.base` (two-way) or the head of the branch it joins.'
---

## Definition

The mirror is the only writer of a `git` DISTD-02 destination from this repository: the `mirror` command, which
`scripts/forge-mirror.sh` and `scripts/forge-mirror-by-hand.sh` call for the one entry they serve. A push is its write of one VERSD-04
release. The mirror commit of a release is the commit it builds:

- its tree: the DISTD-06 `git` render, plus, with `two-way`, the DISTD-13 destination-only files of its parent;
- its parent: `git.sync.base` with `two-way`, else the head of the DISTD-09 branch it joins; none only on a branch the
  mirror creates.

The same release on the same parent gives the same DISTD-07 compared files.

## Test

`./fhevm-npm-cli check distribution git <key> --all -vv` marks each commit on a ref the mirror owns of a `one-way`
destination: `mirror commit of vX.Y.Z` when its tree is that release's render, else `not mirror` (main's first commit,
the merge of `mirror-<tag>`, or a DISTR-11.5 finding).
