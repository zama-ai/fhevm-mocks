---
id: DOCSI-06
tag: TODO
group: Docs
title: No script verifies quoted revert messages against code builders
severity: medium
short: DOCSR-03.2 has no automated check comparing revert messages quoted on troubleshooting pages against product code.
---

## Gap

No script collects revert messages from product builders or literal `require` strings to fail when a page quotes a
message that the code does not produce.

Affects DOCSR-03.
