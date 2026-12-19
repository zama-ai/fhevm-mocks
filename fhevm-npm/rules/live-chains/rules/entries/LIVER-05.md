---
id: LIVER-05
tag: GAP
group: Live chains
short: On each live host chain, every host contract in `fhevm-chains.config.json` answers `getVersion()` with the exact version its vendored source declares in the current generation of `host-contracts-cleartext`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - LIVEI-05
---

## Rule

Terms: LIVED-01 chains config, LIVED-04 live host chain, GENED-02 live generation.

Scope: every LIVED-04 live host chain, compared at one block per chain against the vendored host contracts of the
current `host-contracts-cleartext` generation.

**LIVER-05.1** Every host contract that `fhevm-chains.config.json` lists for a live host chain has a vendored source
declaring its version in the current `host-contracts-cleartext` generation.

**LIVER-05.2** On each live host chain (verified `eth_chainId`, one block per chain), every listed host contract
answers `getVersion()` with the exact version its vendored source declares.

**LIVER-05.3** Never write an expected version by hand to make the check pass; once the user decides, bring chains and
vendored sources back in line by vendoring the release the chains run.
