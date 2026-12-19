---
id: DOCSI-09
tag: TODO
group: Docs
title: publish check does not run doc, reference, or link checks yet
severity: high
short: DOCSR-04.4 is not enforced on the npm publish path (`publish check` runs neither reference, page, nor JSON link checks).
---

## Gap

`publish check` does not invoke the automated checks for PUBAPIR-01, DOCSR-01, DOCSR-03.1, DOCSR-03.4, or a JSON/URL
link check over `doc.seeAlso` and `outside` links.

Affects DOCSR-04.
