---
kind: definitions
prefix: TOPO
groups:
  Workspace: The workspace root, its manifest, and how packages install.
  Kinds: The kind of each package of the workspace.
---

# Topology definitions

The topology rules, `TOPOR-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `TOPOD-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                   | Description                                                 | Definitions | Full text                           |
| ----------------------- | ----------------------------------------------------------- | ----------- | ----------------------------------- |
| [Workspace](#workspace) | The workspace root, its manifest, and how packages install. | 10          | [workspace.md](groups/workspace.md) |
| [Kinds](#kinds)         | The kind of each package of the workspace.                  | 8           | [kinds.md](groups/kinds.md)         |

## Workspace

| ID                                         | Name               | Aliases | Short definition                                                                                                                  | Issues   |
| ------------------------------------------ | ------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------- | -------- |
| [TOPOD-01](entries/TOPOD-01.md) `[STABLE]` | Workspace root     |         | The directory that holds `npm-manifest.json`: the `--root` of an `fhevm-npm` check.                                               |          |
| [TOPOD-02](entries/TOPOD-02.md) `[STABLE]` | Repository root    |         | The top folder of the git repository that holds the workspace root.                                                               |          |
| [TOPOD-03](entries/TOPOD-03.md) `[STABLE]` | Workspace manifest |         | The file `npm-manifest.json` at the workspace root: the source of truth of the topology, with one entry per package.              |          |
| [TOPOD-04](entries/TOPOD-04.md) `[STABLE]` | Installation root  |         | An entry of kind `workspace-root`: the directory where `npm install` runs once for the members its `workspaces` lists.            |          |
| [TOPOD-05](entries/TOPOD-05.md) `[STABLE]` | Member             |         | An entry of the workspace manifest with `member: true`; its `memberOf` names its installation root.                               |          |
| [TOPOD-14](entries/TOPOD-14.md) `[STABLE]` | Discovered set     |         | The package folders that git sees under the workspace root, which the workspace manifest must key one by one.                     |          |
| [TOPOD-15](entries/TOPOD-15.md) `[STABLE]` | Generated banner   |         | A line among the first lines of a file, within the limits that `path-status --help` prints, that says a generator wrote the file. |          |
| [TOPOD-16](entries/TOPOD-16.md) `[STABLE]` | Path field         |         | A field of the workspace manifest whose value, or whose keys, name a file or a folder.                                            | TOPOI-20 |
| [TOPOD-17](entries/TOPOD-17.md) `[STABLE]` | Path pattern       |         | One of the four `$defs` of the workspace manifest's schema that give a path field its form.                                       | TOPOI-20 |
| [TOPOD-18](entries/TOPOD-18.md) `[STABLE]` | Gate               |         | The workspace pre-build check gate: the validator checks that need no generated output.                                           | TOPOI-24 |

## Kinds

| ID                                          | Name                        | Aliases           | Short definition                                                                                                                           | Issues |
| ------------------------------------------- | --------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| [TOPOD-06](entries/TOPOD-06.md) `[STABLE]`  | Published package           | published payload | A package of `kind: published`: it may leave the workspace; whether and where, DISTD-01.                                                   |        |
| [TOPOD-07](entries/TOPOD-07.md) `[RETIRED]` | npm-distributed package     |                   | Replaced by DISTD-04.                                                                                                                      |        |
| [TOPOD-08](entries/TOPOD-08.md) `[STABLE]`  | Dev package                 | dev owner         | A private development package that owns one published package and holds its scripts, configuration and tests.                              |        |
| [TOPOD-09](entries/TOPOD-09.md) `[STABLE]`  | Shared helper               |                   | A private development package whose code other packages of the workspace import, and that owns no published package.                       |        |
| [TOPOD-10](entries/TOPOD-10.md) `[STABLE]`  | Internal consumer           |                   | A private development package that owns no published package and that no package imports: an end-to-end suite, a template, or its tooling. |        |
| [TOPOD-11](entries/TOPOD-11.md) `[STABLE]`  | Standalone project          |                   | An entry of the workspace manifest that installs on its own, with its own lockfile, and is no installation root.                           |        |
| [TOPOD-12](entries/TOPOD-12.md) `[STABLE]`  | Non-package                 |                   | A `package.json` with no name, that sets metadata for its directory inside another package.                                                |        |
| [TOPOD-13](entries/TOPOD-13.md) `[STABLE]`  | Private development package |                   | A member of an installation root that never leaves the workspace: a dev package, a shared helper or an internal consumer.                  |        |

<!-- END GENERATED INDEX -->
