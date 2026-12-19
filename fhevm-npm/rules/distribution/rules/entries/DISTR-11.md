---
id: DISTR-11
tag: GAP
group: Git mirror
short: Git holds every release from `git.history.since` on its layout; a tag never moves, `main` only moves forward, and the mirror writes only its own refs.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DISTI-07
---

## Rule

Terms: DISTD-01 distribution entry, VERSD-04 release, DISTD-04 npm-distributed package, DISTD-06 render, DISTD-07
compared file, DISTD-08 since, DISTD-09 layout, DISTD-10 sync mode, DISTD-16 mirror commit.

Scope: the `git` destination of every distribution entry with `git.sync.mode: one-way` (a `two-way` one is DISTR-12's),
read on GitHub; DISTR-11.1 to DISTR-11.4 only with a non-`null` `git.history.since`, for each release from there.

**DISTR-11.1** The destination holds the tag `vX.Y.Z` for each release from `git.history.since`. A prerelease tag
`vX.Y.Z-A` is a finding; other tags are not the mirror's (DISTD-09).

**DISTR-11.2** Each tagged commit lies where the DISTD-09 layout puts it, and its compared files equal those of its
release's `git` render.

**DISTR-11.3** A tag never moves: the mirror creates it only by publishing its GitHub release, once the tag is shown
absent or on the commit DISTD-09 names.

**DISTR-11.4** `main` moves only forward: the mirror moves it only to a release higher than the one it holds, by a
fast-forward or, under `lines` onto a new branch, by a forced update. After the fact, under `lines`, `main` is at the
highest release.

**DISTR-11.5** The mirror writes only for a VERSD-04 release, once per release, and only the refs its layout owns. With `one-way`, every commit
on an owned ref is a mirror commit, the merge commit of the mirror's own pull request `mirror-<tag>`, or the first
commit of `main` when the mirror created it.

**DISTR-11.6** With DISTD-04 npm-published, npm holds a release before the mirror's first write for it.
