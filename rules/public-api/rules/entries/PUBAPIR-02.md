---
id: PUBAPIR-02
tag: GAP
group: Public API
short: Every example in an API reference names a runnable test region that calls or names the documented item.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - PUBAPII-02
---

## Rule

Terms: TOPOD-01 workspace root, PUBAPID-01 API reference, PUBAPID-02 example region.

Scope: every `doc.examples` entry in every PUBAPID-01 API reference in `{param:root}`.

**PUBAPIR-02.1** Every example in `doc.examples` names an existing test file and PUBAPID-02 example region executed by
the package's test suite. The region holds one test function (with setup outside the region) and, outside comments and
string literals, calls the documented function or names the documented type, error, or constant.
