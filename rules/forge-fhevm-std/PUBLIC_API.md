# Public and internal files of forge-fhevm-std

Paths are relative to `foundry/forge-fhevm-std/pkg/src/`. This table says which files are public, for the text
rules. The elements of the published API, its functions, types, errors and constants, are declared item by item in `foundry/forge-fhevm-std/reference/`,
by the `/// @custom:api` tags of the sources ([FR-44](rules/entries/FR-44.md)), and every file that holds such an
item is public.

A file is public unless it lives in a folder whose name starts with `_`. The two private folders are `_private/`,
written by hand, and `_host/`, generated from `host-contracts-cleartext`. A test that imports a private file is
outside the promise of the package: the file can change or move in any version.

| Status   | Files                                                                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public   | `TestFhevm.sol`                                                                                                                                                                                   |
| Public   | `StdFhevm*.sol`: `StdFhevm.sol`, `StdFhevmBase.sol`, `StdFhevmChains.sol`, `StdFhevmCheats.sol`, `StdFhevmDecrypt.sol`, `StdFhevmDecryptPublic.sol`, `StdFhevmEncrypt.sol`, `StdFhevmVersion.sol` |
| Public   | `IFhevm.sol`, `LibEncryptedInput.sol`, `LibPlaintexts.sol`, `TypedValue.sol`                                                                                                                      |
| Public   | `config/DebugZamaConfig.sol`                                                                                                                                                                      |
| Internal | `_private/`, all files                                                                                                                                                                            |
| Internal | `_host/`, all files                                                                                                                                                                               |
