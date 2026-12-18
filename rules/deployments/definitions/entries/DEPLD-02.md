---
id: DEPLD-02
tag: STABLE
group: Deployments
name: Event record
aliases: []
short: One numbered folder `<seq>-<deploy|upgrade|hotfix>-v<release>-<YYYY-MM-DD>/` under a deployment stack.
---

## Definition

An event record is a folder directly under a DEPLD-01 deployment stack named
`<seq>-<deploy|upgrade|hotfix>-v<release>-<YYYY-MM-DD>`, recording one finalized on-chain event (`deploy`, `upgrade`,
or `hotfix`). `<seq>` is a two-digit zero-padded integer (`00`, `01`, …). Below `1.0.0`, `v<release>` is
`v<minor>.<patch>` (generation `0.<minor>`); from `1.0.0` on, `v<major>.<minor>.<patch>` (generation
`<major>.<minor>`).

## Test

`./fhevm-npm-cli check deployments -vv` lists each event record folder it checks.
