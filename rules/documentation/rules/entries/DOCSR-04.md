---
id: DOCSR-04
tag: GAP
group: Docs
short: Reference prose is site-agnostic, product docs follow the owner writing standard, doc sites stay isolated from workspace builds, and docs pass validation before npm publish.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DOCSI-08
  - DOCSI-09
  - DOCSI-10
---

## Rule

Terms: TOPOD-01 workspace root, PUBAPID-01 API reference, PUBAPID-02 example region, DOCSD-01 docs folder.

Scope: every PUBAPID-01 API reference, DOCSD-01 docs folder, doc site, and npm publish path in `{param:root}`.

**DOCSR-04.1** PUBAPID-01 reference prose uses plain site-agnostic Markdown: no callout syntax (`:::note`), no MDX/JSX,
and no inline links to other items or external URLs outside `doc.seeAlso`.

**DOCSR-04.2** Every hand-written `.md` page under a DOCSD-01 docs folder (excluding `skills/`, `SUMMARY.md`, and
generated error pages) follows the owner's writing standard: complete copyable guide examples using only the product's
public API, OK / Not OK pairs for traps with a comment on the offending line, one-to-two sentence explanations after
quoted code blocks, consequence-matched callouts (`warning` for failing tests / irreversible actions, `danger` for
silent false passes / loss of funds or secrets), and no `#` comments inside copyable command blocks.

**DOCSR-04.3** A doc site reads only its product's PUBAPID-01 reference, PUBAPID-02 examples, and DOCSD-01 pages; the
workspace builds, tests, and publishes with any doc site removed.

**DOCSR-04.4** Before publishing a package with a PUBAPID-01 reference on npm, all doc and reference checks pass, every
link resolves, and `./fhevm-npm-cli doc-review` reports no unreviewed doc changes.
