# Proposal: attach the cleartext layer to a fork by wrapping, not swapping

Based on release/0.14.x (commit 22e341a).
A readable implementation of the wrapper design that Fable 5.2 prototyped in the investigation of
2026-12-05, outside this repository.

## The idea in one paragraph

On a fork of a live chain, forge-fhevm-std today **swaps** five implementations behind the chain's proxies
for its vendored cleartext ones (`LibForgeFhevmUpgrade.upgradeToCleartext`). That runs the vendored code on
the chain's storage, which is only right while the chain's code and storage layout match the vendored ones.
The wrapper keeps the **chain's own code** running: the executor and HCULimit proxies get a thin wrapper that
delegatecalls the implementation the chain deployed and records cleartexts and HCU readings on the side; the
ACL and the two verifiers are not touched at all.

## Forge only, in forge-fhevm-std only

The wrapper is a forge-only mechanism, so it lives only in forge-fhevm-std, in its hand-written `_private/`
folder. **host-contracts-cleartext is not touched**, and neither is forge-fhevm-std's `_host/`, its byte-for-byte
copy: on this branch both are identical to release/0.14.x.

```sh
git diff --stat 22e341a -- host-contracts-cleartext foundry/forge-fhevm-std/pkg/src/_host   # prints nothing
```

So the wrapper has **zero impact on a real upgrade or deployment**: the contracts that `pkg/ts/upgrade.ts` and
the deployment scripts send to a chain come from host-contracts-cleartext, which does not change, and the
generation upgrade forge-fhevm-std runs on a fork (`LibForgeFhevmUpgrade.upgradeFromPreviousGeneration`) is
untouched. The wrapper only uses `_host/`'s public building blocks (`LibHostUpgradeCode`, `LocalHostBytecode`,
the generated interfaces).

An earlier version of this work put the wrappers in host-contracts-cleartext's Forge payload; it is kept
locally for comparison.

## What it fixes, today

On a mainnet fork, the deployed ACL names a ConfidentialBridge; the ACL this package vendors is compiled with
none, though both report `ACL v0.5.0`. After today's swap the bridge's calls revert `SenderNotAllowed`. With
the wrapper the ACL is the chain's and the bridge keeps its rights. Both behaviours are tests:
`foundry/forge-fhevm-std/test/forkWrapper/MainnetAclBridge.t.sol`.

## Reading order

| #   | File                                                               | What to read                                                                                                 |
| --- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| 1   | `foundry/forge-fhevm-std/pkg/src/_private/ForkExecutorWrapper.sol` | the executor wrapper: delegate, then record the result's cleartext; `fallback()` for everything else         |
| 2   | `foundry/forge-fhevm-std/pkg/src/_private/ForkHCULimitWrapper.sol` | the HCULimit wrapper: delegate, then copy the deployed code's transient HCU readings to storage              |
| 3   | `foundry/forge-fhevm-std/pkg/src/_private/LibForkWrapper.sol`      | `wrapWithCleartext`: create the cleartext store as today, install the two wrappers, run the HCU self-test    |
| 4   | `foundry/forge-fhevm-std/pkg/src/_private/FhevmVm.sol`             | `_pointAt` chooses the way (`LibForkPath`); `useCleartextVerifier` and `_resolve` probe the verifiers |
| 5   | `foundry/forge-fhevm-std/test/forkWrapper/ForkWrapper.t.sol`       | mainnet and Sepolia: the chain's code runs, the whole dApp flow, HCU, unknown handles, snapshots             |
| 6   | `foundry/forge-fhevm-std/test/forkWrapper/MainnetAclBridge.t.sol`  | the ACL defect of today's swap, and the wrapper fixing it                                                    |

## How it is switched on

Superseded (owner, 2026-12-08): nothing switches it on from outside. The engine decides alone: a supported
stack is swapped; a stack on a newer protocol takes the newer-stack path (wrap, library signers, fork-time
self-check). There is no setter and no environment variable in the published package (`pkg/src/_private/LibForkPath.sol`).

The test build only (`remappings.txt` of forge-fhevm-std) replaces that file with
`test/support/forkPath/LibForkPath.sol`, which forces the newer-stack path on every fork:

- For a whole run: `FHEVM_TEST_FORCE_NEWER_PATH=true`; `forge-test.sh` runs every entry point once each way.
- In a test: `LibForkPath.pin(address(_fhevmPrivate), LibForkPath.NEWER)` or `LibForkPath.ENGINE`, before the fork.
  A test's setting wins over the variable.

## What changes on a wrapped fork

| Contract       | Today (swap)                                       | Wrapped                                       |
| -------------- | -------------------------------------------------- | --------------------------------------------- |
| FHEVMExecutor  | `CleartextForgeFHEVMExecutor`                      | `ForkExecutorWrapper` → the chain's executor  |
| HCULimit       | `CleartextForgeHCULimit`                           | `ForkHCULimitWrapper` → the chain's HCULimit  |
| ACL            | `CleartextForgeACL`                                | the chain's, untouched                        |
| InputVerifier  | `CleartextInputVerifier`                           | the chain's, untouched (signer swap as today) |
| KMSVerifier    | `CleartextKMSVerifier`                             | the chain's, untouched (signer swap as today) |
| Arithmetic, DB | created, `CleartextForgeArithmetic`, `CleartextDB` | the same, created the same way                |

The SDK takes its production path for encryption and decryption on a wrapped fork (it rebuilds digests and
proofs instead of asking a cleartext verifier). That decision now probes the verifiers instead of the
executor, since a wrapped executor is cleartext while the verifiers are not.

The wrappers are installed with `vm.store` on the ERC-1967 slot: no owner prank, no dependence on the deployed
`_authorizeUpgrade`. A self-test after installation (one `trivialEncrypt`) checks that the HCULimit wrapper
can read the deployed code's HCU readings, and refuses the fork by name (`WrappedHCULimitReadsNothing`) if not.

## Results on this branch

| Run                                                                 | Result                                  |
| ------------------------------------------------------------------- | --------------------------------------- |
| `forge test --match-path "test/forkWrapper/*"` (mainnet, Sepolia)   | 14 passed, 0 failed                     |
| `FHEVM_SKIP_RPC_TESTS=true forge test` (offline, swap path)         | 671 passed, 0 failed, 100 skipped (RPC) |
| `forge test --match-path "test/fork/*"` (today's fork suites, swap) | 46 passed, 0 failed, 16 skipped         |
| `forge fmt --check`, `forge lint` (lint profile)                    | clean                                   |

`make ci`, `make check-generated` and the doc checks were not run.

## Deliberately not done

- **The local stack** keeps today's cleartext contracts. There is no deployed code to be faithful to there.
- **The version gate is unchanged**, so a newer stack (vN+1) is still refused. The investigation ran the
  wrapper on devnet Sepolia (a newer stack), but the SDK's own protocol code (signer swap, proof formats)
  stays bound to vN, and the gate needs a new definition before it is relaxed.
- **No ACL wrapper**: the ACL handle diagnostics of `CleartextForgeACL` (chain-id checks on ACL calls) are
  lost on a wrapped fork.
- **The "reduced swap"** (keep today's executor and HCULimit, stop replacing the ACL and the verifiers),
  which fixes the mainnet ACL defect without a wrapper, is not implemented here.
- **No documentation pages, no public API, no rule changes.**

## Known risks

1. **Two attachment mechanisms** (cleartext contracts locally, wrapper on forks) can drift. The
   investigation's mitigation: run the local suites a second time on a wrapped local stack.
2. **The HCULimit wrapper depends on upstream's transient layout** (`tload(handle)`, `tload(0)`). The
   self-test catches a change at preparation, unless the chain refuses the probe call, in which case the
   check is skipped.
3. **Errors come from the chain's code** on a wrapped fork, while the public interfaces proposed for the
   public-API work describe the vendored code.
4. **Calldata is decoded by the typed wrapper functions** before delegating: malformed calldata reverts in the
   wrapper, not in the deployed code.
5. **No upgrade ever goes through a wrapper, from forge-fhevm-std.** Every `upgradeToAndCall` of the package
   was checked: the generation upgrade runs before the wrapping, in the same `_pointAt`; the cleartext store's
   two proxies are new contracts; and preparing a wrapped fork again takes the "already cleartext" branch,
   which upgrades only a stack of the previous generation, which a wrapped fork never is
   (`test_preparingAgainUpgradesNothing`). The deployed `upgradeToAndCall` would refuse through a wrapper
   (its `onlyProxy` check compares the ERC-1967 slot with its own address), but only a user's own test calling
   it directly on a host proxy could meet that, never forge-fhevm-std and never a real upgrade.
