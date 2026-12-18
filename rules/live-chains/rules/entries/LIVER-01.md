---
id: LIVER-01
tag: HOLD
group: Live chains
short: '`fhevm-chains.config.json` matches the protocol registry `main` head, has unique host chain IDs per group, and is never edited by hand.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: LIVED-01 chains config.

Scope: `{param:root}/fhevm-chains.config.json`, compared against the protocol registry `main` head.

**LIVER-01.1** `fhevm-chains.config.json` exists and, ignoring `source.commit`, equals the fresh render of the
protocol registry `main` head.

**LIVER-01.2** Within each network group of `fhevm-chains.config.json`, no two host chains share the same `id`.

**LIVER-01.3** Never edit `fhevm-chains.config.json` by hand; write it only through
`./fhevm-npm-cli sync fhevm-chains --latest`.
