---
id: DOCSI-05
tag: TODO
group: Docs
title: sync doc-versions scans only generated markers in docs/, missing READMEs and prose
severity: medium
short: 'The DOCSR-03.1 check inspects only `<!-- generated: -->` blocks in `docs/`, missing hand-written versions and branches in READMEs and prose.'
---

## Gap

`sync doc-versions` inspects only `<!-- generated: -->` blocks under `docs/`, letting stale versions and release
branches in `pkg/README.md` or unmarked prose pass.

Affects DOCSR-03.
