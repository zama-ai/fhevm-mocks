---
id: TOOLI-06
tag: TODO
group: Tooling
title: No script check verifies that compile writes only gitignored output
severity: high
short: TOOLR-03.2 has no automated check ensuring `compile` never rewrites a git-tracked file.
---

## Gap

No gate in `fhevm-npm` verifies that running `compile` leaves tracked files untouched. Until a script check exists,
`checks/TOOLR-03.2.prompt.md` covers newly added or modified `compile` scripts.

Affects TOOLR-03.
