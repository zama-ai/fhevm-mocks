---
id: DEPSI-02
tag: TODO
group: Dependencies
title: Outside consumer link check covers only the registered candidate
severity: high
short: DEPSR-01.3 has no offline check for non-candidate workspace payloads named by version in standalone consumers.
---

## Gap

`test-consumer` checks only the link to the registered candidate; a second workspace payload named by registry version
in a standalone consumer (or any standalone project outside `consumerTests`) is not caught.

Affects DEPSR-01.
