---
id: DISTD-06
tag: EVOLVING
group: Destinations
name: Render
short: The files a destination must hold for a release, built from the payload at the release commit as that destination requires.
---

## Definition

The render of a DISTD-01 distribution entry, for a commit of this repository and a DISTD-02 destination, is the set
of files the destination must hold, built from the payload at that commit. The render of a VERSD-04 release is the
render at its release commit.

- `npm`: what `publish pack`, run with the CLI of that commit, makes after the build of that commit (the build target
  the publish workflow runs; none for a payload without one); each `file:` link rendered to its VERSD-03 rendered
  range;
- `soldeer`: the tracked files, unchanged;
- `git`, by `git.content.kind`: `tree`, the tracked files unchanged; `rendered`, the tracked files with `package.json`
  rendered as for npm, plus a lockfile generated at render time.

## Test

`./fhevm-npm-cli publish pack <key>`, after the build, makes the npm render; `./fhevm-npm-cli mirror build <key> <tag>` the Git one
(planned).

## What can change

A new way for a Git copy to differ is a new content kind. A filter on the file set would add fields to `git.content`.
