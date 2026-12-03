---
title: Set up
description: Create the Foundry project of the tutorial, with @fhevm/forge installed by forge install and Soldeer.
---

# Set up the project

The project uses Foundry only: forge install puts `forge-std`, `encrypted-types` and `@fhevm/forge` in `lib/`, and
Soldeer puts `@fhevm/solidity` in `dependencies/`.

## 1. Create the project

```sh
forge init --empty fhe-counter
cd fhe-counter
```

## 2. Configure Forge

Replace `foundry.toml` with:

<!-- generated:
[profile.default]
src = "src"
test = "test"
libs = ["lib"]
solc_version = "{{solc}}"
evm_version = "cancun"

[dependencies]

[soldeer]
remappings_generate = false
-->

```toml
[profile.default]
src = "src"
test = "test"
libs = ["lib"]
solc_version = "0.8.24"
evm_version = "cancun"

[dependencies]

[soldeer]
remappings_generate = false
```

The empty `[dependencies]` table and `remappings_generate = false` keep Soldeer from asking questions and from
rewriting `remappings.txt`.

## 3. Install the packages

Run the Soldeer install last: Soldeer adds `dependencies` to `libs`, and forge install writes into the last folder of
`libs`.

<!-- generated:
forge install foundry-rs/forge-std@v{{forgeStd}}
forge install confidential-token-association/encrypted-types@{{encryptedTypesTag}}
forge install fhevm-forge=zama-ai/fhevm-forge@v{{version}}
forge soldeer install @fhevm-solidity~{{solidity}}
-->

```sh
forge install foundry-rs/forge-std@v1.11.0
forge install confidential-token-association/encrypted-types@v0.4.0
forge install fhevm-forge=zama-ai/fhevm-forge@v0.14.0
forge soldeer install @fhevm-solidity~0.13.4
```

## 4. Map the imports

Write `remappings.txt`:

<!-- generated:
forge-std/=lib/forge-std/src/
encrypted-types/=lib/encrypted-types/
@fhevm/solidity/=dependencies/@fhevm-solidity-{{solidity}}/
@fhevm/forge/=lib/fhevm-forge/src/
-->

```text
forge-std/=lib/forge-std/src/
encrypted-types/=lib/encrypted-types/
@fhevm/solidity/=dependencies/@fhevm-solidity-0.13.4/
@fhevm/forge/=lib/fhevm-forge/src/
```

## 5. Build

```sh
forge build
```

With no source yet, Forge prints `Nothing to compile`.

The project has this layout:

```text
fhe-counter/
├── foundry.toml
├── remappings.txt
├── lib/
│   ├── encrypted-types/
│   ├── fhevm-forge/
│   └── forge-std/
├── dependencies/
│   └── @fhevm-solidity-…/
├── script/
├── src/
└── test/
```

## Next

[First contract](first-contract.md): write `FHECounter`.
