# Live chains

Live chains are what the workspace states about deployed FHEVM networks: contract addresses, FHETest deployments and
their blocks, and live host-contract versions. Read this page before you change `fhevm-chains.config.json`, any
deployed-address copy, `fhetest-deployments.json`, or a pinned fork block in `ALL_TESTS.json`.

## The model

- **Chains config** (LIVED-01): `fhevm-chains.config.json`, the one source of deployed FHEVM addresses, synced from
  the protocol registry (LIVER-01).
- **Deployed-address copy** (LIVED-02): any other file holding deployed FHEVM addresses; agrees with the chains
  config and takes aliases/default RPCs from `forge-std` (LIVER-02).
- **FHETest deployment** (LIVED-03): an entry of `fhetest-deployments.json`; consistent offline with the chains
  config, `ALL_TESTS.json`, and `FHETestFixtures.sol` (LIVER-03), and proved on chain (LIVER-04).
- **Live host chain** (LIVED-04): each checked `mainnet` or `testnet` host whose deployed host contracts report the
  exact vendored versions of the current `host-contracts-cleartext` generation (LIVER-05).

## How-tos

- **Sync `fhevm-chains.config.json` and regenerate copies** (LIVEH-01).
- **Regenerate deployed-address copies** (LIVEH-02).
- **Raise a pinned `forge-fhevm-std` fork block** (LIVEH-03).

## Look up

- `./fhevm-npm-cli check forge-std-chains -vv`: checked `StdFhevmChains.sol` and `DevnetChains.sol` entries.
- `./fhevm-npm-cli check fhetest-consistency -vv`: checked FHETest deployments and pinned fork tests.
- `./fhevm-npm-cli path-status <path>`: whether a chains config or generated copy is editable.

## Verify

- LIVER-02 and LIVER-03 run offline. LIVER-01 needs the network and authenticated `gh`; LIVER-04 needs archive RPCs;
  LIVER-05 needs live RPCs.
