---
id: DEPLR-01
tag: HOLD
group: Deployments
short: Each stack lives at `deployments/<chain>/<stack>/` with contiguous numbered event folders from `00-deploy` and any unfinished attempts under `aborted/`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: DEPLD-01 deployment stack, DEPLD-02 event record, DEPLD-03 aborted attempt, DEPLD-04 legacy flat record,
LIVED-01 chains config.

Scope: every folder and file under `{param:root}/deployments/`.

**DEPLR-01.1** Each `<chain>` folder under `deployments/` is a host chain key of LIVED-01 holding only DEPLD-01 stack
folders and an optional `README.md`; each stack folder holds only DEPLD-02 event records, `aborted/`, and an optional
`README.md` (or a DEPLD-04 legacy flat record, never mixed with event records or `aborted/`).

**DEPLR-01.2** A non-legacy stack holds at least one DEPLD-02 event record, numbered contiguously from `00`, with
`00` as the sole `deploy`.

**DEPLR-01.3** `<stack>/aborted/` holds only DEPLD-03 aborted attempts and an optional `README.md`. An aborted
attempt never holds `verify-report.json` in its `outDir` and is never referenced as a `previous` (DEPLR-03.2,
DEPLR-03.3).
