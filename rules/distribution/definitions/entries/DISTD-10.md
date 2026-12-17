---
id: DISTD-10
tag: STABLE
group: Git mirror
name: Sync mode
short: 'Who may commit to a Git destination: `one-way`, the mirror only; `two-way`, others too, reconciled through a base.'
---

## Definition

The sync mode of a `git` DISTD-02 destination, `git.sync.mode`, is one of two:

- `one-way`: only the mirror (DISTD-16) writes commits on a DISTD-09 owned ref.
- `two-way`: others may commit to `main`. Ours is the payload at the checked-out commit, theirs the head of `main`. Base (`git.sync.base`) is
  the commit of `main` both last agreed on: the tagged commit of the last push, or theirs at the last import.
  `git.sync.baseSource` is the commit of this repository that produced it: the release commit of the push, or the
  commit holding exactly the import of theirs, before ours is merged on top. The base invariant: the DISTD-06 render of
  the payload at `git.sync.baseSource` equals base on DISTD-07 compared files.

A fetch puts a `two-way` destination in the first state that fits, in this order: no base (`git.sync.base` is `null`);
rewritten (theirs does not descend from base); then, on compared files, in sync (theirs and ours unchanged since base),
ahead (ours changed), behind (theirs changed), diverged (both changed).

## Test

`./fhevm-npm-cli check distribution git-sync <key>` prints the state (planned).
