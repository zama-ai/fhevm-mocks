---
id: LIVER-02
tag: GAP
group: Live chains
short: Every deployed-address copy equals `fhevm-chains.config.json`, keeps `devnet` out of `StdFhevmChains.sol`, and takes aliases and default RPC URLs only from `forge-std`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - LIVEI-01
  - LIVEI-02
  - LIVEI-03
  - LIVEI-06
---

## Rule

Terms: LIVED-01 chains config, LIVED-02 deployed-address copy.

Scope: every LIVED-02 deployed-address copy in `{param:root}`, compared offline against `fhevm-chains.config.json`.

**LIVER-02.1** `common-vendored/src/fhevm-chains.ts` exists and equals the fresh render of `fhevm-chains.config.json`.

**LIVER-02.2** `foundry/forge-fhevm-std/pkg/src/StdFhevmChains.sol` and
`foundry/forge-fhevm-std/test/shared/DevnetChains.sol` have no duplicate `(group, chainId)`, place `devnet` only in
`DevnetChains.sol` and `mainnet`/`testnet` only in `StdFhevmChains.sol`, and match `fhevm-chains.config.json` in both
directions on host contracts, gateway contracts, and `relayerUrl`.

**LIVER-02.3** Every other workspace copy of deployed FHEVM addresses equals `fhevm-chains.config.json`.

**LIVER-02.4** Never add an override or fallback for a chain `forge-std` does not know (bump `forge-std` instead), and
never let `<ALIAS>_RPC_URL` or `[rpc_endpoints]` replace `forge-std`'s default RPC URL in `StdFhevmChains.sol`.
