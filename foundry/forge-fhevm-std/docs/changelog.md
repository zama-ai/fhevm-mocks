---
title: Changelog
description: The changes of each version of @fhevm/forge that a test must follow, with the import to change.
---

# Changelog

This page lists, for each version of `@fhevm/forge`, the changes that break a test written for the version before, and
the line to change.

## 0.14.0

### `fhevm` is a member of `TestFhevm`, and no longer an import

In 0.13.1, `fhevm` was a constant of the file `@fhevm/forge/FhevmVm.sol`, and a test imported `fhevm`:

```solidity
import {fhevm} from "@fhevm/forge/FhevmVm.sol";
```

In 0.14.0, this import does not compile: `FhevmVm.sol` moved to the internal folder `_private/`. `fhevm` is now an
`internal constant` of `StdFhevmBase`, a contract that `TestFhevm` inherits. A contract that inherits `TestFhevm` calls
`fhevm.createSelectFork(...)` with no import, as the contract calls `vm`. Delete the import.

The type of `fhevm` changed from `IFhevmVm` to `IFhevm`, which `@fhevm/forge/IFhevm.sol` declares:

- **Kept**, with the same signature: the forms of `createSelectFork` and `createFork` that take a `FhevmChain`,
  `selectFork`, `rollFork`, `activeFork`, `isForked`, `protocol`, `snapshotState`, `revertToState`, `setAnvilMirror`
  and `anvilMirror`.
- **Added**: `hasProtocol`.
- **Removed from `fhevm`**: every other function of `IFhevmVm`, the forms of `createSelectFork` and `createFork` that
  take a URL included. These functions are internal. To fork, pass a chain:
  `fhevm.createSelectFork(getFhevmChain("testnet", "sepolia"))`.

### Two structs moved to `IFhevm.sol`

| Struct                | Import in 0.13.1           | Import in 0.14.0         |
| --------------------- | -------------------------- | ------------------------ |
| `FhevmHCUMeter`       | `@fhevm/forge/FhevmVm.sol` | `@fhevm/forge/IFhevm.sol` |
| `FhevmProtocolConfig` | `@fhevm/forge/FhevmVm.sol` | `@fhevm/forge/IFhevm.sol` |

### Files moved to `_private/`

Five files left the root of the package for the folder `_private/`. The code of `_private/` is internal and not
supported, as [What the package supports](index.md#what-the-package-supports) says.

| File in 0.13.1          | File in 0.14.0                   |
| ----------------------- | -------------------------------- |
| `FhevmVm.sol`           | `_private/FhevmVm.sol`           |
| `LibEncryptedTypes.sol` | `_private/LibEncryptedTypes.sol` |
| `LibFhevmFail.sol`      | `_private/LibFhevmFail.sol`      |
| `LibFhevmProtocol.sol`  | `_private/LibFhevmProtocol.sol`  |
| `LibFhevmVersion.sol`   | `_private/LibFhevmVersion.sol`   |

Four declarations left a public file for a new file of `_private/`:

| Declaration                               | File in 0.13.1               | File in 0.14.0                         |
| ----------------------------------------- | ---------------------------- | -------------------------------------- |
| `PERMIT_VERSION_V1`, a constant           | `StdFhevmDecrypt.sol`        | `_private/DecryptPermitsConstants.sol` |
| `MAX_USER_DECRYPT_DURATION_DAYS`, a constant | `StdFhevmDecrypt.sol`     | `_private/DecryptPermitsConstants.sol` |
| `FhevmChainKey`, a struct                 | `StdFhevmChains.sol`         | `_private/FhevmChainKeyStruct.sol`     |
| `IForgeEnv`, an interface                 | `config/DebugZamaConfig.sol` | `_private/IForgeEnv.sol`               |
