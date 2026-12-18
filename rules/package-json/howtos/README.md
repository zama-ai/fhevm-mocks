---
kind: howtos
prefix: PKGF
groups:
  package.json fields: Each how-to changes a field of a listed package.json, or a list or order that the package.json fields rules read.
---

# package.json fields how-tos

The steps of the package.json fields tasks. A how-to that fixes the break of a sub-rule lists it in its `fixes` field.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `PKGFH-`.

| How-to tag  | Meaning                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `[DRAFT]`   | The steps are written but no agent has run them end to end yet.                                                     |
| `[TESTED]`  | An agent ran every step end to end on a clean tree, and the check of each rule it fixes held after.                 |
| `[STALE]`   | The how-to is still wanted, but a command, file, or field it names changed. The fix goes to the how-to.             |
| `[RETIRED]` | The how-to is withdrawn: its task no longer exists, or another how-to replaces it. Delete the text and keep the ID. |

To read the full text of every live how-to on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                                      | Description                                                                                                       | Howtos | Full text                                             |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | ------ | ----------------------------------------------------- |
| [package.json fields](#packagejson-fields) | Each how-to changes a field of a listed package.json, or a list or order that the package.json fields rules read. | 9      | [packagejson-fields.md](groups/packagejson-fields.md) |

## package.json fields

| ID                                        | How-to                                                 | Short how-to                                                                                                                                                   | Fixes                              |
| ----------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| [PKGFH-01](entries/PKGFH-01.md) `[DRAFT]` | Fix an entry point target                              | When an entry point names a target that is missing or out of form, correct the field, or the build step that writes the target.                                | PKGFR-01.1, PKGFR-01.2, PKGFR-01.3 |
| [PKGFH-02](entries/PKGFH-02.md) `[DRAFT]` | Set the type of a package.json                         | When a listed package.json has no type, a type other than module or commonjs, or the type its consumer folder does not register, edit its type.                | PKGFR-02.1, PKGFR-02.2             |
| [PKGFH-03](entries/PKGFH-03.md) `[DRAFT]` | Match the manifest type to the declared module formats | When packages.<key>.type of npm-manifest.json differs from the module formats its package.json declares (PKGFD-03), edit one of them.                          | PKGFR-02.3                         |
| [PKGFH-04](entries/PKGFH-04.md) `[DRAFT]` | Make Node load a target in its declared format         | When Node loads a JavaScript target of main, module or exports in another format than the one declared for it, fix its build step or its nearest package.json. | PKGFR-02.4                         |
| [PKGFH-05](entries/PKGFH-05.md) `[DRAFT]` | Add a required field, or remove an excluded one        | When a listed package.json lacks a field its kind requires, or holds one its kind excludes, add or remove that field.                                          | PKGFR-03.1, PKGFR-03.2             |
| [PKGFH-06](entries/PKGFH-06.md) `[DRAFT]` | Change the required or excluded fields of a kind       | Edit the required or excluded list of a kind in npm-manifest.json, then the listed package.json files of that kind.                                            |                                    |
| [PKGFH-07](entries/PKGFH-07.md) `[DRAFT]` | Sort the keys of the listed package.json files         | When the top-level keys or the scripts of a listed package.json are out of order, sort every listed package.json.                                              | PKGFR-04.1, PKGFR-04.2             |
| [PKGFH-08](entries/PKGFH-08.md) `[DRAFT]` | Change the order of the top-level keys                 | Edit packageJsonFieldOrder, then sort every listed package.json.                                                                                               |                                    |
| [PKGFH-09](entries/PKGFH-09.md) `[DRAFT]` | Match @types/node to engines.node                      | When engines.node is out of form, or a @types/node spec has another major, change the spec, or both when the supported Node changes.                           | PKGFR-05.1, PKGFR-05.2             |

<!-- END GENERATED INDEX -->
