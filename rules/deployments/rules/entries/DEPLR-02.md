---
id: DEPLR-02
tag: GAP
group: Deployments
short: Each record holds its config, tool commit, and required out-dir files with no scratch, `.git`, or `simulation`, matches its folder identity, and is dated by its defining transaction's UTC block day.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DEPLI-01
  - DEPLI-02
  - DEPLI-03
  - DEPLI-04
  - DEPLI-05
---

## Rule

Terms: DEPLD-01 deployment stack, DEPLD-02 event record, DEPLD-03 aborted attempt, DEPLD-04 legacy flat record,
LIVED-01 chains config.

Scope: every DEPLD-02 event record, DEPLD-03 aborted attempt, and DEPLD-04 legacy flat record under
`{param:root}/deployments/`.

**DEPLR-02.1** The record holds `<kind>.config.json` (`deploy` for a DEPLD-04 legacy record) with a relative `outDir`
inside the record, `tool-commit.txt` starting with a 40-hex commit matching `manifest.toolCommit` when
`manifest.toolCommit` is present, and in `outDir`: `manifest.json`, `addresses.sol`, `journal.jsonl`, `event.json`
(exempt only on pre-`toolCommit` deploys), plus `progress.jsonl` and `verify-report.json` on an `upgrade` or `hotfix`
event; it holds no `.git`, no forge scratch, and no `manifest.simulation` key.

**DEPLR-02.2** `config.deploymentId` and `manifest.deploymentId` equal `<stack>`, `manifest.chainId` equals `<chain>`'s
chain id in LIVED-01, `config.admin` equals `manifest.admin` (case-insensitive), and in a DEPLD-02 event record
`manifest.version` and `manifest.packageVersion` (exempt only on pre-`toolCommit` deploys) match the folder's
generation and `v<release>`.

**DEPLR-02.3** When `event.json` is present, its `kind` matches the record (`aborted` for an attempt, `deploy` for a
legacy record), and `defining`, `first`, and `last` transactions appear in `journal.jsonl` at their claimed blocks
with `first.block` equal to the journal's lowest block and `first.block <= defining.block <= last.block` (`defining`
is `last` for a deploy, `first` for an attempt, and `ACLOwner.upgrade` for an upgrade or hotfix); for a DEPLD-02
event record or DEPLD-03 aborted attempt, the folder date equals `defining`'s UTC block day.
