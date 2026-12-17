---
id: DISTD-09
tag: STABLE
group: Git mirror
name: Layout
short: 'Where a Git destination puts each release: `lines` (a branch per `X.Y`, and `main`) or `main` only; it names the refs the mirror owns.'
---

## Definition

The layout of a `git` DISTD-02 destination, `git.history.layout`, names the branch each VERSD-04 release joins:

- `lines`: `release/X.Y.x`, and `main` at the highest release;
- `main`: `main`.

On a branch the mirror creates, the release is its DISTD-16 mirror commit. Otherwise it joins through the branch
`mirror-<tag>`, holding the mirror commit, merged into the branch by a pull request with a merge commit. The tag
`vX.Y.Z` is on the commit of the branch whose DISTD-07 compared files equal the render: the mirror commit, or that merge
commit.

The refs the mirror owns are the branches its layout names, the tags of the releases from `git.history.since`, and
`mirror-<tag>`.

## Test

`./fhevm-npm-cli list-distributions` prints the layout (planned).
