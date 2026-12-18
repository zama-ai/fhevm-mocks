---
id: DEPLR-03
tag: GAP
group: Deployments
short: Across a stack's events, generations, patches, dates, and defining blocks move forward, and every non-deploy event or attempt links to its predecessor's manifest by path and sha256.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DEPLI-02
  - DEPLI-06
  - DEPLI-07
---

## Rule

Terms: DEPLD-01 deployment stack, DEPLD-02 event record, DEPLD-03 aborted attempt.

Scope: the ordered event sequence and aborted attempts of each DEPLD-01 deployment stack under
`{param:root}/deployments/`.

**DEPLR-03.1** An `upgrade` moves one DEPLD-02 generation up; a `hotfix` stays in its generation with a higher patch;
event dates never decrease; defining blocks strictly increase between consecutive events.

**DEPLR-03.2** A `deploy` has no `previous`. Every later event's `manifest.previous` has a relative `path` (from
`manifest.json`) resolving to the previous event's `manifest.json` or a byte-identical copy kept inside this event's
folder, `sha256` equal to those bytes, and `deploymentId`, `chainId`, `version`, and `packageVersion` matching that
previous event; when `config.previousManifest` is set (relative to the record root), it resolves to the same file as
`previous.path`.

**DEPLR-03.3** A `deploy` attempt has no `previous`; every other DEPLD-03 aborted attempt links the same way to the
event of this stack it started from.
