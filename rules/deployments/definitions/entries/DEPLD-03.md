---
id: DEPLD-03
tag: STABLE
group: Deployments
name: Aborted attempt
aliases: []
short: A folder `aborted/<YYYY-MM-DD>-<kind>-v<release>-<n>/` under a deployment stack for an unfinished attempt that sent transactions.
---

## Definition

An aborted attempt is a folder under `<stack>/aborted/` named `<YYYY-MM-DD>-<deploy|upgrade|hotfix>-v<release>-<n>`,
with `v<release>` as in DEPLD-02 and `<n>` a non-negative integer, recording an unfinished attempt that sent at least
one transaction on chain. It sits outside the DEPLD-02 event sequence.

## Test

`./fhevm-npm-cli check deployments -vv` lists each aborted attempt folder it checks.
