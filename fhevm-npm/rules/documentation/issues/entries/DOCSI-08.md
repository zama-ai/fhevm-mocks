---
id: DOCSI-08
tag: TODO
group: Docs
title: No check verifies workspace builds and passes with doc sites deleted
severity: medium
short: DOCSR-04.3 has no automated check proving the workspace builds, tests, and publishes with doc sites removed.
---

## Gap

No check temporarily removes doc-site folders and verifies that pre-build, test, and publish checks still pass, nor
verifies that a doc site reads only its product's reference, examples, and `docs/` pages.

Affects DOCSR-04.
