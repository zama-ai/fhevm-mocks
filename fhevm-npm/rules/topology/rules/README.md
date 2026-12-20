---
kind: rules
prefix: TOPO
groups:
  Manifest: Read these rules before you add, remove or move a package, or change `npm-manifest.json` or its schema.
  Packages: Read these rules before you change the kind, the membership, the name or the owner of a package.
  Validators: Read these rules before you change how a check finds a path, or the order of the checks in the gate.
---

# Topology rules

Which packages the workspace holds, how `npm-manifest.json` records them, how they install, and which package owns
which. The terms are in [definitions/](../definitions/README.md), `TOPOD-<NN>`.

## Rule tags until `make ci` runs these checks

`./fhevm-npm-cli check --rule <ID>` runs the check of each rule, but no make target runs it yet. That gap holds for
every rule, so the rule tag leaves it out. A rule is `HOLD` when the command named in its `## Check` exits 0 on the
repository and its `issues` field names no open issue. Otherwise the tags of `.claude/skills/reg-rules/TAGS.json`
apply as written.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `TOPOR-`.

| Rule tag     | Meaning                                                                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[HOLD]`     | The text is accurate, and the code follows it. Nothing needs a fix.                                                                                                                   |
| `[STALE]`    | The rule is still wanted, but its text names files, symbols, commands, or versions that changed, or it relies on a definition or fact that went stale. The fix goes to the rule text. |
| `[RETIRED]`  | The rule is withdrawn: what it governs no longer exists, or another rule replaces it. Delete the rule text and keep the ID.                                                           |
| `[VIOLATED]` | The text is accurate and still wanted, but the code does not follow it. The fix goes to the code.                                                                                     |
| `[CONFLICT]` | The rule contradicts or repeats another rule. The fix is a decision, then one rule changes or merges.                                                                                 |
| `[GAP]`      | The rule is wanted and the repository follows it today, but no check, or only a weaker check, enforces it. The fix goes to the check.                                                 |

To read the full text of every live rule on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                     | Description                                                                                             | Rules | Full text                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------- | ----- | ------------------------------------- |
| [Manifest](#manifest)     | Read these rules before you add, remove or move a package, or change `npm-manifest.json` or its schema. | 2     | [manifest.md](groups/manifest.md)     |
| [Packages](#packages)     | Read these rules before you change the kind, the membership, the name or the owner of a package.        | 3     | [packages.md](groups/packages.md)     |
| [Validators](#validators) | Read these rules before you change how a check finds a path, or the order of the checks in the gate.    | 1     | [validators.md](groups/validators.md) |

## Manifest

| ID                                      | Short rule                                                                                                                                                                                                                                                                   | Old number | Issues   |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------- |
| [TOPOR-01](entries/TOPOR-01.md) `[GAP]` | The workspace manifest lists every package that git sees under the workspace root exactly once, keyed by its folder path, its workspace paths stay inside their root, and the fields that name a package name a key.                                                         |            | TOPOI-03 |
| [TOPOR-02](entries/TOPOR-02.md) `[GAP]` | The workspace manifest validates against its JSON Schema, each path field of the schema takes its path pattern by `$ref`, the loader accepts the same values, the manifest's values match them, the schema states every loader check it can express, and the manifest loads. |            | TOPOI-03 |

## Packages

| ID                                       | Short rule                                                                                                                                                                                              | Old number | Issues |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------ |
| [TOPOR-03](entries/TOPOR-03.md) `[HOLD]` | Each installation root lists exactly its members by explicit path; the kind decides membership, a published name has one member, and a member lives in its root's folder.                               |            |        |
| [TOPOR-04](entries/TOPOR-04.md) `[HOLD]` | A private development package is named `…-dev`, sets `"private": true` and `"version": "0.0.0"`; a published package's name never ends in `-dev`; every `package.json#name` matches its manifest entry. |            |        |
| [TOPOR-05](entries/TOPOR-05.md) `[HOLD]` | Each `published` package has one `dev` owner at `<owner key>/pkg`; the payload carries no development scripts or dependencies, and the owner packs it.                                                  |            |        |

## Validators

| ID                                      | Short rule                                                                                                                                        | Old number | Issues             |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------ |
| [TOPOR-06](entries/TOPOR-06.md) `[GAP]` | A test runs the checks below the repository root, and the gate runs `check manifest-coverage` before any check that loads the workspace manifest. |            | TOPOI-23, TOPOI-24 |

<!-- END GENERATED INDEX -->
