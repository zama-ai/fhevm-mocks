---
kind: howtos
prefix: DOCS
groups:
  Docs: CLI steps for syncing generated documentation.
---

# Docs how-tos

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DOCSH-`.

| How-to tag  | Meaning                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `[DRAFT]`   | The steps are written but no agent has run them end to end yet.                                                     |
| `[TESTED]`  | An agent ran every step end to end on a clean tree, and the check of each rule it fixes held after.                 |
| `[STALE]`   | The how-to is still wanted, but a command, file, or field it names changed. The fix goes to the how-to.             |
| `[RETIRED]` | The how-to is withdrawn: its task no longer exists, or another how-to replaces it. Delete the text and keep the ID. |

To read the full text of every live how-to on one page, open [groups/all.md](groups/all.md).

## Groups

| Group         | Description                                    | Howtos | Full text                 |
| ------------- | ---------------------------------------------- | ------ | ------------------------- |
| [Docs](#docs) | CLI steps for syncing generated documentation. | 2      | [docs.md](groups/docs.md) |

## Docs

| ID                                        | How-to                            | Short how-to                                                                                   | Fixes      |
| ----------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------- | ---------- |
| [DOCSH-01](entries/DOCSH-01.md) `[DRAFT]` | Sync generated doc version blocks | To regenerate version blocks in product `docs/` pages from build/CI sources.                   | DOCSR-03.1 |
| [DOCSH-02](entries/DOCSH-02.md) `[DRAFT]` | Sync @fhevm/forge error pages     | To regenerate `@fhevm/forge` package and host-contract error pages from reference and NatSpec. | DOCSR-03.4 |

<!-- END GENERATED INDEX -->
