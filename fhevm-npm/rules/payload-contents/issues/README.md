---
kind: issues
prefix: PAYL
next-id: 5
groups:
  Code: Each issue is a change to the code repository, and a new or tighter check fails first.
---

# Payload contents issues

The open work on the checks of the payload contents rules. A rule that an issue affects lists the issue in its `issues`
field, and the issue names the sub-rules it affects.

When an issue is closed, remove its ID from the `issues` field of each rule it affects, then retire it.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `PAYLI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group         | Description                                                                            | Issues | Full text                 |
| ------------- | -------------------------------------------------------------------------------------- | ------ | ------------------------- |
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 2      | [code.md](groups/code.md) |

## Code

| ID                                       | Issue                                                       | Severity | Short issue                                                                                                                        | Old number |
| ---------------------------------------- | ----------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [PAYLI-03](entries/PAYLI-03.md) `[TODO]` | Makefile compile targets calling pack:tarball are unchecked | high     | `PAYLR-03.3.cel` checks dev owner `package.json#scripts.compile`, but no check inspects Makefile compile targets.                  |            |
| [PAYLI-04](entries/PAYLI-04.md) `[TODO]` | Release workflow lists publish order by hand                | critical | `.github/workflows/sdk-cleartext-publish-release.yml` hardcodes job publish order instead of verifying it against `publish order`. |            |

<!-- END GENERATED INDEX -->
