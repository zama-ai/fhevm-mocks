---
title: Changelog
description: The changes of each version of @fhevm/forge that break a test, one line for each change.
---

# Changelog

The changes of each version of `@fhevm/forge` that break a test written for the version before.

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
