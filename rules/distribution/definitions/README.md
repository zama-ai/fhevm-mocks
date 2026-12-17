---
kind: definitions
prefix: DIST
groups:
  Declaration: The `distribution` of a manifest entry, the entries it marks, and the guard that reads it.
  Destinations: The places a release goes to, and what each must hold.
  Git mirror: How a Git destination holds its releases, and how a two-way one comes back.
---

# Distribution definitions

The distribution rules, `DISTR-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DISTD-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                         | Description                                                                                | Definitions | Full text                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------ | ----------- | ----------------------------------------- |
| [Declaration](#declaration)   | The `distribution` of a manifest entry, the entries it marks, and the guard that reads it. | 6           | [declaration.md](groups/declaration.md)   |
| [Destinations](#destinations) | The places a release goes to, and what each must hold.                                     | 4           | [destinations.md](groups/destinations.md) |
| [Git mirror](#git-mirror)     | How a Git destination holds its releases, and how a two-way one comes back.                | 6           | [git-mirror.md](groups/git-mirror.md)     |

## Declaration

| ID                                          | Name                       | Aliases                                      | Short definition                                                                                                                          | Issues |
| ------------------------------------------- | -------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| [DISTD-01](entries/DISTD-01.md) `[STABLE]`  | Distribution entry         |                                              | The workspace manifest entry of a published package that carries `distribution`; its payload is the folder of its key.                    |        |
| [DISTD-03](entries/DISTD-03.md) `[RETIRED]` | Release                    |                                              | Replaced by VERSD-04.                                                                                                                     |        |
| [DISTD-04](entries/DISTD-04.md) `[STABLE]`  | npm-distributed package    | npm-distributed payload, npm-published entry | A distribution entry whose `distribution` has the key `npm`: npm-published with `release: here`, not npm-published with `none`.           |        |
| [DISTD-05](entries/DISTD-05.md) `[STABLE]`  | Git-only entry             |                                              | A distribution entry with a `git` destination and no npm release: no `npm`, or `npm.release: none`.                                       |        |
| [DISTD-14](entries/DISTD-14.md) `[STABLE]`  | Previous-generation origin |                                              | Where the previous generation's folder is copied from: a repository, its owning branch, a pinned commit, and the files allowed to differ. |        |
| [DISTD-15](entries/DISTD-15.md) `[STABLE]`  | Publish guard              |                                              | The check that refuses to publish a payload to a destination the manifest does not give it.                                               |        |

## Destinations

| ID                                           | Name          | Aliases | Short definition                                                                                                                   | Issues |
| -------------------------------------------- | ------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------ |
| [DISTD-02](entries/DISTD-02.md) `[EVOLVING]` | Destination   |         | A place outside the repository that holds the releases of a distribution entry: npm, Git or Soldeer.                               |        |
| [DISTD-06](entries/DISTD-06.md) `[EVOLVING]` | Render        |         | The files a destination must hold for a release, built from the payload at the release commit as that destination requires.        |        |
| [DISTD-07](entries/DISTD-07.md) `[STABLE]`   | Compared file |         | A file that a comparison between a Git destination and a render reads: neither generated at render time nor destination-only.      |        |
| [DISTD-08](entries/DISTD-08.md) `[STABLE]`   | Since         |         | The first release a destination must hold, and from which it holds every release of its branch's line; `null`: none from here yet. |        |

## Git mirror

| ID                                         | Name                  | Aliases | Short definition                                                                                                                              | Issues |
| ------------------------------------------ | --------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| [DISTD-09](entries/DISTD-09.md) `[STABLE]` | Layout                |         | Where a Git destination puts each release: `lines` (a branch per `X.Y`, and `main`) or `main` only; it names the refs the mirror owns.        |        |
| [DISTD-10](entries/DISTD-10.md) `[STABLE]` | Sync mode             |         | Who may commit to a Git destination: `one-way`, the mirror only; `two-way`, others too, reconciled through a base.                            |        |
| [DISTD-11](entries/DISTD-11.md) `[STABLE]` | Import                |         | Bringing the changes of a two-way Git destination, from base to theirs, back into the payload.                                                |        |
| [DISTD-12](entries/DISTD-12.md) `[STABLE]` | Owned value           |         | A value in a file of a Git destination that this repository decides and the DISTD-06 render writes.                                           |        |
| [DISTD-13](entries/DISTD-13.md) `[STABLE]` | Destination-only file |         | A file of a two-way Git destination that matches `git.destinationOnly`: the destination owns it, the payload never holds it.                  |        |
| [DISTD-16](entries/DISTD-16.md) `[STABLE]` | Mirror commit         |         | The commit the mirror builds for a release: its tree the Git render, its parent `git.sync.base` (two-way) or the head of the branch it joins. |        |

<!-- END GENERATED INDEX -->
