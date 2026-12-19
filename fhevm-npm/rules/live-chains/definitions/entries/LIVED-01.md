---
id: LIVED-01
tag: STABLE
group: Live chains
name: Chains config
aliases: []
short: '`fhevm-chains.config.json` at the workspace root, the one source of deployed FHEVM addresses rendered from the protocol registry.'
---

## Definition

The chains config is `fhevm-chains.config.json` at the TOPOD-01 workspace root, rendered from the private protocol
registry `zama-ai/protocol-registry-internal`. Its `source.commit` records the registry revision of the last sync.

## Test

`./fhevm-npm-cli path-status fhevm-chains.config.json` prints `path: ./fhevm-chains.config.json`.
