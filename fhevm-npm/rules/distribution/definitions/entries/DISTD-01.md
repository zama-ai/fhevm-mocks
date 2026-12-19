---
id: DISTD-01
tag: STABLE
group: Declaration
name: Distribution entry
short: The workspace manifest entry of a published package that carries `distribution`; its payload is the folder of its key.
---

## Definition

A distribution entry is an entry of the TOPOD-03 workspace manifest, of a TOPOD-06 published package, that carries
`distribution`, keyed by DISTD-02 destination. Its payload is the folder of its key. A published package without
`distribution`: DISTR-02.

## Test

`./fhevm-npm-cli version list` prints a non-empty `distribution` column for its key.

## Examples

- ✅ `./foundry/forge-fhevm-std/pkg`: `distribution` names npm, Git and Soldeer.
- ❌ `./host-contracts-cleartext/<vN-1>/pkg`: published, inside the previous generation, no `distribution`.
