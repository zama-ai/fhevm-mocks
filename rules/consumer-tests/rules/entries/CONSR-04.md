---
id: CONSR-04
tag: GAP
group: Consumer tests
short: Consumer tests that share external state outside their own process run one at a time.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - CONSI-05
---

## Rule

Terms: CONSD-01 registered consumer.

Scope: every CONSD-01 registered consumer in `{param:root}`.

**CONSR-04.1** Any consumer test suite whose tests share external state (a node, port, account nonce, or shared file)
runs serially; tests on isolated in-process networks need no serial mode.
