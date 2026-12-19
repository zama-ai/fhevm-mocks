---
id: DOCSI-10
tag: TODO
group: Docs
title: Reference check verifies non-emptiness only for doc strings
severity: medium
short: No automated check rejects MDX, JSX, callout syntax, or URLs to other reference items inside reference JSON prose.
---

## Gap

The PUBAPIR-01 check verifies only that `doc` and parameter, return, and field descriptions are non-empty; no automated
check rejects site-specific MDX/JSX, callout syntax, or inline URLs in reference JSON prose (covered by the
DOCSR-04.1 prompt until automated).

Affects DOCSR-04.
