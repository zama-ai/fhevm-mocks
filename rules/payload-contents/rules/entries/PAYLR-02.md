---
id: PAYLR-02
tag: HOLD
group: Payload contents
short: Every npm-distributed payload declares a minimal `exports` map, and no internal consumer or Git-only package declares `exports`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: TOPOD-10 internal consumer, DISTD-04 npm-distributed payload, DISTD-05 Git-only package.

Scope: every DISTD-04 npm-distributed payload, TOPOD-10 internal consumer, and DISTD-05 Git-only package in
`{param:root}`.

**PAYLR-02.1** Every npm-distributed payload declares `exports` in `package.json`.

**PAYLR-02.2** No internal consumer and no Git-only package declares `exports` in `package.json`.

**PAYLR-02.3** Every npm-distributed payload's `exports` map stays minimal, exposing only its intended public entry
points.
