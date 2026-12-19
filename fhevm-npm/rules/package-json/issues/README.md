---
kind: issues
prefix: PKGF
next-id: 15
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
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 9      | [code.md](groups/code.md) |

## Code

| ID                                       | Issue                                             | Severity | Short issue                                                                                                                    | Old number |
| ---------------------------------------- | ------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| [PKGFI-01](entries/PKGFI-01.md) `[TODO]` | A wildcard target whose folder is a file passes   | high     | check package-json-paths accepts a file where PKGFR-01.2 needs a folder.                                                       |            |
| [PKGFI-02](entries/PKGFI-02.md) `[TODO]` | Some entry points are unread                      | high     | check package-json-paths reads no target of bin, package.json#browser or typesVersions, nor an imports string starting with /. |            |
| [PKGFI-03](entries/PKGFI-03.md) `[TODO]` | No check decides the form of a target             | medium   | No command decides PKGFR-01.3, and check package-json-paths reads a question mark as a wildcard.                               |            |
| [PKGFI-04](entries/PKGFI-04.md) `[TODO]` | The loader refuses a package.json with no rule ID | medium   | A listed package.json the loader refuses stops every command that loads it, exit 2, and the message names no sub-rule.         |            |
| [PKGFI-05](entries/PKGFI-05.md) `[TODO]` | No CEL rule reads the type value                  | medium   | Only the loader reads the value of package.json#type; no rule-level check decides PKGFR-02.1.                                  |            |
| [PKGFI-07](entries/PKGFI-07.md) `[TODO]` | The consumer type is read from folder names       | medium   | check package-json decides PKGFR-02.2 by the folder name test-consumer/cjs or esm, not by consumerTests.                       |            |
| [PKGFI-08](entries/PKGFI-08.md) `[TODO]` | No check reads the format Node loads a target in  | high     | No command decides PKGFR-02.4; the declared module formats are read from the fields only.                                      |            |
| [PKGFI-10](entries/PKGFI-10.md) `[TODO]` | No command prints the declared module formats     | low      | No command prints a key's declared module formats, packages.<key>.type or packages.<key>.browser.                              |            |
| [PKGFI-12](entries/PKGFI-12.md) `[TODO]` | The key-order fix writes the previous generation  | critical | check package-json --sort, a writer under check, rewrites every listed package.json, those R-04 freezes included.              |            |

<!-- END GENERATED INDEX -->
