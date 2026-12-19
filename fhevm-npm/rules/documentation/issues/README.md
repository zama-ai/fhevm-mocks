---
kind: issues
prefix: DOCS
next-id: 11
groups:
  Docs: Open gaps in documentation checks.
---

# Docs issues

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DOCSI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group         | Description                        | Issues | Full text                 |
| ------------- | ---------------------------------- | ------ | ------------------------- |
| [Docs](#docs) | Open gaps in documentation checks. | 10     | [docs.md](groups/docs.md) |

## Docs

| ID                                           | Issue                                                                              | Severity | Short issue                                                                                                                                        | Old number |
| -------------------------------------------- | ---------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [DOCSI-01](entries/DOCSI-01.md) `[TODO]`     | Stub pages, missing hardhat/v3/plugin pages, and no mode review                    | high     | The DOCSR-01.2 check does not reject stub pages or check page documentation modes, and `hardhat/v3/plugin/docs/` has no pages or `SUMMARY.md` yet. |            |
| [DOCSI-02](entries/DOCSI-02.md) `[TODO]`     | Export map check validates outside table form only                                 | medium   | The DOCSR-01.3 check does not verify `outside` paths against `zama-ai/fhevm` or check that `outside` URLs return HTTP 200.                         |            |
| [DOCSI-03](entries/DOCSI-03.md) `[QUESTION]` | No installation page or runnable install test lane yet                             | medium   | DOCSR-02.1 has no installation page or runnable install test lane yet, and needs an owner decision on prerequisites and verification steps.        |            |
| [DOCSI-04](entries/DOCSI-04.md) `[QUESTION]` | No script compares quoted page blocks with listed tested sources                   | medium   | DOCSR-02.2 and DOCSR-02.3 have no source list or script comparing quoted blocks with tested sources and test lanes.                                |            |
| [DOCSI-05](entries/DOCSI-05.md) `[TODO]`     | sync doc-versions scans only generated markers in docs/, missing READMEs and prose | medium   | The DOCSR-03.1 check inspects only `<!-- generated: -->` blocks in `docs/`, missing hand-written versions and branches in READMEs and prose.       |            |
| [DOCSI-06](entries/DOCSI-06.md) `[TODO]`     | No script verifies quoted revert messages against code builders                    | medium   | DOCSR-03.2 has no automated check comparing revert messages quoted on troubleshooting pages against product code.                                  |            |
| [DOCSI-07](entries/DOCSI-07.md) `[TODO]`     | No sync readme command generates product pkg/README.md yet                         | medium   | DOCSR-03.3 has no `sync readme` generator or `--check` gate yet.                                                                                   |            |
| [DOCSI-08](entries/DOCSI-08.md) `[TODO]`     | No check verifies workspace builds and passes with doc sites deleted               | medium   | DOCSR-04.3 has no automated check proving the workspace builds, tests, and publishes with doc sites removed.                                       |            |
| [DOCSI-09](entries/DOCSI-09.md) `[TODO]`     | publish check does not run doc, reference, or link checks yet                      | high     | DOCSR-04.4 is not enforced on the npm publish path (`publish check` runs neither reference, page, nor JSON link checks).                           |            |
| [DOCSI-10](entries/DOCSI-10.md) `[TODO]`     | Reference check verifies non-emptiness only for doc strings                        | medium   | No automated check rejects MDX, JSX, callout syntax, or URLs to other reference items inside reference JSON prose.                                 |            |

<!-- END GENERATED INDEX -->
