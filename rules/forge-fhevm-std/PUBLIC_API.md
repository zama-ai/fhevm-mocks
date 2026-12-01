# Public and internal files of forge-fhevm-std

Paths are relative to `foundry/forge-fhevm-std/pkg/src/`. This table says which files are public, for the text
rules. The functions and types of the published API are declared item by item in `foundry/forge-fhevm-std/reference/`,
by the `/// @custom:api` tags of the sources ([FR-44](rules/entries/FR-44.md)), and every file that holds such an
item is public.

| Status   | Files                                                                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public   | `TestFhevm.sol`                                                                                                                                                                                   |
| Public   | `StdFhevm*.sol`: `StdFhevm.sol`, `StdFhevmBase.sol`, `StdFhevmChains.sol`, `StdFhevmCheats.sol`, `StdFhevmDecrypt.sol`, `StdFhevmDecryptPublic.sol`, `StdFhevmEncrypt.sol`, `StdFhevmVersion.sol` |
| Public   | `LibEncryptedInput.sol`, `TypedValue.sol`                                                                                                                                                         |
| Internal | `Lib*.sol`: `LibEncryptedTypes.sol`, `LibFhevmFail.sol`, `LibFhevmProtocol.sol`, `LibFhevmVersion.sol`, `LibPlaintexts.sol`                                                                       |
| Internal | `FhevmVm.sol`                                                                                                                                                                                     |
| Internal | `config/`: `DebugZamaConfig.sol`                                                                                                                                                                  |
| Internal | `_host/`, all files                                                                                                                                                                               |
