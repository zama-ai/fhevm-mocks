---
kind: issues
prefix: PKGF
groups:
  Code: Each issue is a change to the code repository, and a new or tighter check fails first.
---

# package.json fields issues

The open work on the checks of the package.json rules. A rule that an issue affects lists the issue in its `issues`
field, and the issue names the sub-rules it affects.

When an issue is closed, remove its ID from the `issues` field of each rule it affects, then retire it.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `PKGFI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group         | Description                                                                            | Issues | Full text                 |
| ------------- | -------------------------------------------------------------------------------------- | ------ | ------------------------- |
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 14     | [code.md](groups/code.md) |

## Code

| ID                                          | Issue                                             | Short issue                                                                                                                    | Old number |
| ------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| [PKGFI-01](entries/PKGFI-01.md) `[TODO]`    | A wildcard target whose folder is a file passes   | check package-json-paths accepts a file where PKGFR-01.2 needs a folder.                                                       |            |
| [PKGFI-02](entries/PKGFI-02.md) `[TODO]`    | Some entry points are unread                      | check package-json-paths reads no target of bin, package.json#browser or typesVersions, nor an imports string starting with /. |            |
| [PKGFI-03](entries/PKGFI-03.md) `[TODO]`    | No check decides the form of a target             | No command decides PKGFR-01.3, and check package-json-paths reads a question mark as a wildcard.                               |            |
| [PKGFI-04](entries/PKGFI-04.md) `[TODO]`    | The loader refuses a package.json with no rule ID | A listed package.json the loader refuses stops every command that loads it, exit 2, and the message names no sub-rule.         |            |
| [PKGFI-05](entries/PKGFI-05.md) `[TODO]`    | No CEL rule reads the type value                  | Only the loader reads the value of package.json#type; no rule-level check decides PKGFR-02.1.                                  |            |
| [PKGFI-06](entries/PKGFI-06.md) `[TODO]`    | An absent consumer type reads as a wrong one      | For a consumer package, check package-json prints the same message for an absent type and a wrong one.                         |            |
| [PKGFI-07](entries/PKGFI-07.md) `[TODO]`    | The consumer type is read from folder names       | check package-json decides PKGFR-02.2 by the folder name test-consumer/cjs or esm, not by consumerTests.                       |            |
| [PKGFI-08](entries/PKGFI-08.md) `[TODO]`    | No check reads the format Node loads a target in  | No command decides PKGFR-02.4; the declared module formats are read from the fields only.                                      |            |
| [PKGFI-09](entries/PKGFI-09.md) `[TODO]`    | The schema accepts browser true                   | The workspace manifest schema allows packages.<key>.browser true, which PKGFR-02.5 forbids.                                    |            |
| [PKGFI-10](entries/PKGFI-10.md) `[TODO]`    | No command prints the declared module formats     | No command prints a key's declared module formats, packages.<key>.type or packages.<key>.browser.                              |            |
| [PKGFI-11](entries/PKGFI-11.md) `[TODO]`    | A kind may have no pair                           | The schema lets npm-manifest.json#packageJson leave out a kind, which turns PKGFR-03 off for it.                               |            |
| [PKGFI-12](entries/PKGFI-12.md) `[TODO]`    | The key-order fix writes the previous generation  | check package-json --sort, a writer under check, rewrites every listed package.json, those R-04 freezes included.              |            |
| [PKGFI-13](entries/PKGFI-13.md) `[RETIRED]` | Nothing decides PKGFR-01.4                        | No longer used.                                                                                                                |            |
| [PKGFI-14](entries/PKGFI-14.md) `[RETIRED]` | Nothing decides PKGFR-03.4                        | No longer used.                                                                                                                |            |

<!-- END GENERATED INDEX -->
