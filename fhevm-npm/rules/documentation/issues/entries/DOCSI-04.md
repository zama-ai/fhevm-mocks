---
id: DOCSI-04
tag: QUESTION
group: Docs
title: No script compares quoted page blocks with listed tested sources
severity: medium
short: DOCSR-02.2 and DOCSR-02.3 have no source list or script comparing quoted blocks with tested sources and test lanes.
---

## Gap

No product maintains a source list, and no script compares quoted source/config blocks in `docs/` pages against their
origin files/regions or verifies that every listed source runs in a test lane. Owner decision needed: how a product
declares its listed sources (the answer fixes the manifest/config format the new check reads).

Affects DOCSR-02.
