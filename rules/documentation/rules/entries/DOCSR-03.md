---
id: DOCSR-03
tag: GAP
group: Docs
short: Versions, quoted revert messages, product READMEs, and `@fhevm/forge` error pages are derived from code and config rather than written by hand.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DOCSI-05
  - DOCSI-06
  - DOCSI-07
---

## Rule

Terms: TOPOD-01 workspace root, PUBAPID-01 API reference, DOCSD-01 docs folder.

Scope: every DOCSD-01 docs folder and published `pkg/README.md` of every published API product in `{param:root}`.

**DOCSR-03.1** Every version number, version range, or release branch on a product page or `pkg/README.md` comes from
the file that build or CI reads for it (never written by hand), and every generated version block matches its template.

**DOCSR-03.2** Every revert message quoted on a product page (such as a troubleshooting message box) matches the text
built by product code (from a builder function with named sample values, a literal `require` string, or a code path
reproducing the revert).

**DOCSR-03.3** Each product's published `pkg/README.md` is generated from its DOCSD-01 pages and tested sources, never
written by hand.

**DOCSR-03.4** `@fhevm/forge`'s error pages (`docs/reference/errors.md` and `docs/reference/host-contract-errors.md`)
are generated from its PUBAPID-01 reference and host-contract NatSpec (`@notice` required on host errors); no error is
described by hand and no error from a `_private/` or `_host/` file is listed.
