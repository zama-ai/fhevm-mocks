---
title: Changelog
description: The changes of each version of @fhevm/forge that break a test, one line for each change.
---

# Changelog

The changes of each version of `@fhevm/forge` that break a test written for the version before.
Each version also lists, under Chains, the built-in chains that it adds, and the addresses and default groups that it
changes.

## 0.14.2

Version 0.14.2 breaks no test: the API and the built-in chains are the same as in 0.14.1. Version 0.14.2 changes the
install only.

### `@fhevm/forge/` maps itself

The package now ships a `foundry.toml` that maps `@fhevm/forge/` to its `src/`. When the package is in a folder of
`libs`, as after a forge install (`lib/`) or a Soldeer install (`dependencies/`), Forge reads that file and maps
`@fhevm/forge/` by itself. An npm install is not in `libs`, so its `remappings.txt` line stays.

- **Do** check the mapping with `forge remappings`: the list holds `@fhevm/forge/` once.
- **Avoid** reading `remappings.txt` to find the installed sources after a forge install or a Soldeer install: the
  `@fhevm/forge/` line is no longer there.

`@fhevm/forge` is also on Soldeer, as `@fhevm-forge`. [Installation](installation.md) gives the setup of each
method.

## 0.14.1

Version 0.14.1 adds one revert to `setFhevmChain` and changes what a fork prepares before a test runs. Version 0.14.1
also adds public interfaces for the host contracts: a test that imports a file of `_host/` compiles, but has a public
file to import instead. And `DebugZamaConfig.sol` follows `@fhevm/solidity` 0.14.9 on BSC and BSC Testnet.

### `setFhevmChain` checks `kmsGeneration`

`setFhevmChain` reverts when the `kmsGeneration` field of the chain breaks the rule of its group. In the groups
`mainnet` and `testnet`, only one chain holds a `KMSGeneration` contract: Ethereum (1) for `mainnet`, Sepolia
(11155111) for `testnet`. On that chain, `kmsGeneration` must be set; on any other chain of the group,
`kmsGeneration` must be the zero address. A chain of the `local` group is not checked.

- **Do** leave `kmsGeneration` at the zero address unless the chain is the one chain of its group listed above.
- **Avoid** copying the `FhevmChain` of Sepolia to register another chain of the same group without clearing
  `kmsGeneration`.

### `DebugZamaConfig` knows BSC and BSC Testnet

`DebugZamaConfig.sol` follows `@fhevm/solidity` 0.14.9. On BSC (56) and BSC Testnet (97), a contract built in the
`fhevm-debug` profile gets the addresses of the real FHEVM stack of the chain, as with `@fhevm/solidity`. In 0.14.0,
it got the addresses of the local cleartext stack. `DebugZamaConfig.sol` also adds `ZamaBscConfig`: a contract that
inherits `ZamaBscConfig` now compiles in the `fhevm-debug` profile.

- **Do** use the `fhevm-debug` profile only on a chain that has no FHEVM stack, as on any other chain that
  `@fhevm/solidity` knows.
- **Avoid** forking BSC or BSC Testnet in the `fhevm-debug` profile to get the cleartext stack: the contract now uses
  the real stack of the chain.

### What a fork prepares

These changes compile unchanged, but can change the result of a fork test.

- **The HCU allowlist is off on a fork.** `fhevm.createSelectFork` switches off the allowlist of the `HCULimit`
  contract on the fork, as the in-memory stack does. A contract that the chain does not admit now computes in the
  test. A test that expected `CallerNotAllowlisted` on a fork no longer gets the revert.
  [The HCU allowlist is off](guides/where-tests-run/fork-a-public-chain.md#the-hcu-allowlist-is-off) says what this
  does not prove on the real chain.
- **A chain on a newer protocol is accepted.** In 0.14.0, a fork of a chain whose protocol is newer than the library
  reverted. In 0.14.1, `fhevm.createSelectFork` runs a self-check on the fork, logs one `FUTURE PROTOCOL` warning,
  and the test goes on. A failed self-check reverts with `FUTURE PROTOCOL REFUSED`.
  [Fork a chain on a newer protocol](guides/where-tests-run/fork-a-public-chain.md#fork-a-chain-on-a-newer-protocol)
  explains the warning and the seed of `vm.randomUint`.

### New public files

Version 0.14.1 adds the host contract interfaces and the errors that a test names in `vm.expectRevert`:

| File | Declares |
| --- | --- |
| `@fhevm/forge/interfaces/IACL.sol` | `IACL`: `allow`, `persistAllowed`, `isAllowed`, `isAllowedForDecryption`, `delegateForUserDecryption`, `getUserDecryptionDelegationExpirationDate`, and the ACL errors |
| `@fhevm/forge/interfaces/IInputVerifier.sol` | `IInputVerifier`: `InvalidSigner`, `InvalidChainId`, `InvalidInputHandle`, `InvalidIndex`, `DeserializingInputProofFail`, `EmptyInputProof` |
| `@fhevm/forge/interfaces/IHCULimit.sol` | `IHCULimit`: `HCUTransactionLimitExceeded`, `HCUTransactionDepthLimitExceeded` |
| `@fhevm/forge/interfaces/IFHEVMExecutor.sol` | `IFHEVMExecutor`: `ACLNotAllowed`, `DivisionByZero`, `IncompatibleTypes`, `InvalidType`, `NotPowerOfTwo` |
| `@fhevm/forge/ICleartextErrors.sol` | `ICleartextErrors`: the `CleartextError…` errors of a user or public decryption |

`getFhevmCoprocessorConfigOf(contractAddress)` is new. `getFhevmCoprocessorConfigOf` returns the stack that a contract
stores, as a `FhevmProtocolConfig`. `getCoprocessorConfig` is deprecated: `getCoprocessorConfig` returns a type of
`_host/`.

A test that imports a file of `_host/` still compiles on 0.14.1. `_host/` is not supported, and a later version can
move any of its files. Replace each import:

| Import of `_host/` | Public replacement | Change in the test |
| --- | --- | --- |
| `{IACL}` from `_host/_internal/interfaces/IACL.sol` | `{IACL}` from `@fhevm/forge/interfaces/IACL.sol` | the path only |
| `{IInputVerifier}` from `_host/_internal/interfaces/IInputVerifier.sol` | `{IInputVerifier}` from `@fhevm/forge/interfaces/IInputVerifier.sol` | the path only |
| `{ICleartextHCULimit}` from `_host/_internal/interfaces/ICleartextHCULimit.sol` | `{IHCULimit}` from `@fhevm/forge/interfaces/IHCULimit.sol` | rename `ICleartextHCULimit` to `IHCULimit` |
| `{LibKmsVerifier}` from `_host/shared/LibKmsVerifier.sol`, for its `CleartextError…` errors | `{ICleartextErrors}` from `@fhevm/forge/ICleartextErrors.sol` | rename `LibKmsVerifier` to `ICleartextErrors` |
| `{CoprocessorConfig}` from `_host/shared/LibFhevmCoprocessorConfig.sol`, with `getCoprocessorConfig` | `getFhevmCoprocessorConfigOf`, of type `FhevmProtocolConfig` | fields `ACLAddress`, `CoprocessorAddress`, `KMSVerifierAddress` become `acl`, `executor`, `kmsVerifier` |

Every error keeps its name and parameters, so its selector does not change: a `vm.expectRevert` passes as before.

Before, in 0.14.0:

```solidity
import {ICleartextHCULimit} from "@fhevm/forge/_host/_internal/interfaces/ICleartextHCULimit.sol";

vm.expectRevert(ICleartextHCULimit.HCUTransactionLimitExceeded.selector);
```

After, in 0.14.1:

```solidity
import {IHCULimit} from "@fhevm/forge/interfaces/IHCULimit.sol";

vm.expectRevert(IHCULimit.HCUTransactionLimitExceeded.selector);
```

Before, in 0.14.0:

```solidity
CoprocessorConfig memory config = getCoprocessorConfig(target);
bool same = config.ACLAddress == fhevm.protocol().acl;
```

After, in 0.14.1:

```solidity
FhevmProtocolConfig memory config = getFhevmCoprocessorConfigOf(target);
bool same = config.acl == fhevm.protocol().acl;
```

## 0.14.0

Before, in 0.13.1:

```solidity
import {fhevm, FhevmProtocolConfig} from "@fhevm/forge/FhevmVm.sol";
```

After, in 0.14.0:

```solidity
import {FhevmProtocolConfig} from "@fhevm/forge/IFhevm.sol";
```

### `fhevm`

- `fhevm` is an `internal constant` of `StdFhevmBase`, which `TestFhevm` inherits. `fhevm` was a constant of the file
  `FhevmVm.sol`.
- `import {fhevm} from "@fhevm/forge/FhevmVm.sol";` does not compile. Delete the import.
- The type of `fhevm` is `IFhevm`, of `@fhevm/forge/IFhevm.sol`. The type was `IFhevmVm`.
- `fhevm.hasProtocol()` is new.
- `fhevm.createSelectFork(url)` and `fhevm.createFork(url)` are removed. Pass a `FhevmChain`:
  `fhevm.createSelectFork(getFhevmChain("testnet", "sepolia"))`.
- Every other function of `IFhevmVm` that `IFhevm` does not declare is removed from `fhevm`.

### Moved to `IFhevm.sol`

- `FhevmHCUMeter`: from `@fhevm/forge/FhevmVm.sol` to `@fhevm/forge/IFhevm.sol`.
- `FhevmProtocolConfig`: from `@fhevm/forge/FhevmVm.sol` to `@fhevm/forge/IFhevm.sol`.

### Moved to `_private/`

The folder `_private/` is internal and [not supported](index.md#what-the-package-supports).

- `FhevmVm.sol` → `_private/FhevmVm.sol`
- `LibEncryptedTypes.sol` → `_private/LibEncryptedTypes.sol`
- `LibFhevmFail.sol` → `_private/LibFhevmFail.sol`
- `LibFhevmProtocol.sol` → `_private/LibFhevmProtocol.sol`
- `LibFhevmVersion.sol` → `_private/LibFhevmVersion.sol`
- `PERMIT_VERSION_V1`: from `StdFhevmDecrypt.sol` to `_private/DecryptPermitsConstants.sol`
- `MAX_USER_DECRYPT_DURATION_DAYS`: from `StdFhevmDecrypt.sol` to `_private/DecryptPermitsConstants.sol`
- `FhevmChainKey`: from `StdFhevmChains.sol` to `_private/FhevmChainKeyStruct.sol`
- `IForgeEnv`: from `config/DebugZamaConfig.sol` to `_private/IForgeEnv.sol`

### Chains

- New built-in chain: BNB Smart Chain mainnet, group `mainnet`, alias `bnb_smart_chain`, chain id 56.
  `getFhevmChains(56)` now returns the `mainnet` stack. A test that fell back to `cleartextChain` for chain 56 now forks
  the real stack. A test that registered chain 56 with `setFhevmChain` under another alias now reverts.
- New built-in chain: BNB Smart Chain testnet, group `testnet`, alias `bnb_smart_chain_testnet`, chain id 97.
  `getFhevmChains(97)` now includes the `testnet` stack. A test that registered chain 97 in the `testnet` group with
  `setFhevmChain` under another alias now reverts.
- The default group of `bnb_smart_chain_testnet` is now `testnet`: `getFhevmChain("bnb_smart_chain_testnet")` returns
  the `testnet` stack.
