---
id: DOCSR-02
tag: GAP
group: Docs
short: Installation pages run as written, and quickstart, tutorial, and guide pages quote tested code from listed sources run by test lanes.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DOCSI-03
  - DOCSI-04
---

## Rule

Terms: TOPOD-01 workspace root, PUBAPID-01 API reference, PUBAPID-02 example region, DOCSD-01 docs folder.

Scope: every DOCSD-01 docs folder of a published API product in `{param:root}`.

**DOCSR-02.1** Each product's installation page covers prerequisites, installation commands, and a verification step,
and a test lane runs its install commands as written against the local build.

**DOCSR-02.2** Each quickstart, tutorial, or guide page covers one task, quotes every source and config block from a
tested file or PUBAPID-02 example region, and links every product API name to its PUBAPID-01 reference item.

**DOCSR-02.3** Every source and config block quoted on a page comes from a source listed by the product, and a test
lane runs every listed source.
