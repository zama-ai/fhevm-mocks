---
id: DEPSI-09
tag: TODO
group: Dependencies
title: No check binds distinct major framework dependency groups to distinct installation roots
severity: medium
short: DEPSR-05.1 (`validateDependencyGroupPlacement`) does not verify that distinct framework major groups use separate TOPOD-04 installation roots.
---

## Gap

Moving members of two distinct framework major groups into one TOPOD-04 installation root passes
`validateDependencyGroupPlacement` as long as `memberOf` and `workspaces` agree.

Affects DEPSR-05.
