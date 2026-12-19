---
id: PUBAPIR-01
tag: GAP
group: Public API
short: Every published API product keeps an API reference held equal to its source, with non-empty docs, current `doc.reviewedApi` digests, and complete `groups.json`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - PUBAPII-01
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-06 published package, PUBAPID-01 API reference.

Scope: every TOPOD-06 published package in `{param:root}` that exposes a public API.

**PUBAPIR-01.1** Every published API product keeps a PUBAPID-01 API reference whose items match its public source API
in both directions (signatures, parameters, returns, fields, and errors), with non-empty `doc` and parameter, return,
and field descriptions, at least one example per item, a `doc.reviewedApi` digest matching the current `api` signature,
and a `groups.json` mapping every group ID to its title with no orphan entries. Only a human review may record
`doc.reviewedApi`; never edit `api` by hand to silence a check or record `doc.reviewedApi` without that review.
