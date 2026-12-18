---
id: DEPLR-04
tag: HOLD
group: Deployments
short: Landed records never change against the base ref, a legacy flat record may relocate once as a pure move, and no tool runs inside or hand-writes an archived record.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
  - 'baseRef (string, optional): The git base ref passed to `--base-ref` for merge-base comparison.'
---

## Rule

Terms: DEPLD-02 event record, DEPLD-03 aborted attempt, DEPLD-04 legacy flat record.

Scope: changes under `{param:root}/deployments/` since the merge base with `{param:baseRef}`, and any task touching
`deployments/`.

**DEPLR-04.1** Nothing under a DEPLD-02 event record, DEPLD-03 aborted attempt, or DEPLD-04 legacy flat record that
exists at the merge base is added, modified, deleted, renamed, or retyped, except a single DEPLR-04.2 relocation.

**DEPLR-04.2** A DEPLD-04 legacy flat record may relocate once into `<stack>/00-deploy-v<release>-<YYYY-MM-DD>/` as a
pure byte-for-byte move of every base file to the same relative path with nothing added.

**DEPLR-04.3** Never run a deployment tool inside an archived record folder (copy it outside `deployments/` first)
and never write a record by hand.
