---
kind: issues
prefix: LOCK
groups:
  Code: Each issue is a change to the code repository, and a new or tighter check fails first.
---

# Lockfiles issues

The open work on the checks of the lockfiles rules. A rule that an issue affects lists the issue in its `issues`
field, and the issue names the sub-rules it affects.

When an issue is closed, remove its ID from the `issues` field of each rule it affects, then retire it.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `LOCKI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group         | Description                                                                            | Issues | Full text                 |
| ------------- | -------------------------------------------------------------------------------------- | ------ | ------------------------- |
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 21     | [code.md](groups/code.md) |

## Code

| ID                                          | Issue                                                                                    | Short issue                                                                                                                                                            | Old number |
| ------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [LOCKI-01](entries/LOCKI-01.md) `[RETIRED]` | check lockfiles tests that a lockfile exists, not that git tracks it                     | No longer used.                                                                                                                                                        |            |
| [LOCKI-02](entries/LOCKI-02.md) `[TODO]`    | path-status names npm install as the writer of a consumer lockfile                       | The path-status `reason:` line of a consumer lockfile names the write LOCKR-01.3 forbids and marks the LOCKR-02.2 hand fix do-not-edit.                                |            |
| [LOCKI-03](entries/LOCKI-03.md) `[TODO]`    | A missing consumer lockfile is reported twice                                            | check lockfiles reports a missing consumer lockfile under NR-64 and check scripts reports it again under NR-54.                                                        |            |
| [LOCKI-04](entries/LOCKI-04.md) `[TODO]`    | Nothing detects a write that LOCKR-01.3 forbids                                          | Only test-consumer refuses a link node, at test time and for the consumer's own file: dependencies; nothing else detects a consumer lockfile that npm install rewrote. |            |
| [LOCKI-05](entries/LOCKI-05.md) `[RETIRED]` | check extraneous and the git fallback of check lockfiles read the manifest entries only  | No longer used.                                                                                                                                                        |            |
| [LOCKI-06](entries/LOCKI-06.md) `[RETIRED]` | check lockfiles reads files that are no lockfile                                         | No longer used.                                                                                                                                                        |            |
| [LOCKI-07](entries/LOCKI-07.md) `[RETIRED]` | Nothing decides LOCKR-02.3                                                               | No longer used.                                                                                                                                                        |            |
| [LOCKI-08](entries/LOCKI-08.md) `[TODO]`    | A payload node without a file: resolution is matched by name                             | check consumer-lockfiles matches a payload node with no file: resolved to a published package by name, so a downloaded, git or bare-path node passes.                  |            |
| [LOCKI-09](entries/LOCKI-09.md) `[TODO]`    | A file: node passes whatever package its folder holds                                    | check consumer-lockfiles accepts a file: node whose folder holds any published package, whatever its name.                                                             |            |
| [LOCKI-10](entries/LOCKI-10.md) `[TODO]`    | check consumer-lockfiles accepts a link node                                             | A payload node with link: true passes check consumer-lockfiles.                                                                                                        |            |
| [LOCKI-11](entries/LOCKI-11.md) `[TODO]`    | peerDependencies and optionalDependencies are not read                                   | check consumer-lockfiles reads the file: dependencies of dependencies and devDependencies only.                                                                        |            |
| [LOCKI-12](entries/LOCKI-12.md) `[TODO]`    | Any node of the name satisfies a file: dependency                                        | check consumer-lockfiles accepts any node of the dependency's name, wherever it sits, not the node npm uses for the depender.                                          |            |
| [LOCKI-13](entries/LOCKI-13.md) `[TODO]`    | An aliased node escapes check consumer-lockfiles                                         | check consumer-lockfiles reads a node's package from its key only, so an aliased payload node escapes it.                                                              |            |
| [LOCKI-14](entries/LOCKI-14.md) `[TODO]`    | check installed-optionals reads the manifest entries' lockfiles only                     | check installed-optionals never reads the installed trees of fhevm-npm/ and the docs site.                                                                             |            |
| [LOCKI-15](entries/LOCKI-15.md) `[RETIRED]` | Nothing decides LOCKR-04.2                                                               | No longer used.                                                                                                                                                        |            |
| [LOCKI-16](entries/LOCKI-16.md) `[TODO]`    | make install runs no check after its installs                                            | make install installs the installation roots and runs no check installed-optionals after; check makefile-installs reports it.                                          |            |
| [LOCKI-17](entries/LOCKI-17.md) `[RETIRED]` | check safechain reads part of the lockfiles and nodes, and exits 0 when it cannot decide | No longer used.                                                                                                                                                        |            |
| [LOCKI-18](entries/LOCKI-18.md) `[RETIRED]` | Nothing decides LOCKR-05.2                                                               | No longer used.                                                                                                                                                        |            |
| [LOCKI-19](entries/LOCKI-19.md) `[RETIRED]` | Nothing decides LOCKR-05.4                                                               | No longer used.                                                                                                                                                        |            |
| [LOCKI-20](entries/LOCKI-20.md) `[TODO]`    | No command installs or relocks the tree of a lockfile                                    | the lockfiles how-tos run npm install, npm ci and npm install --package-lock-only, which are no fhevm-npm-cli commands.                                                |            |
| [LOCKI-21](entries/LOCKI-21.md) `[TODO]`    | Nothing decides LOCKR-02.4                                                               | a lockfile updated with --registry, then fixed by hand, looks like one updated through the .npmrc registry.                                                            |            |

<!-- END GENERATED INDEX -->
