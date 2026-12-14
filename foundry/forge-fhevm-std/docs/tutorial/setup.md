---
title: Set up
description: Create the Foundry project of the tutorial, with @fhevm/forge installed by Soldeer.
---

# Set up the project

The project uses Foundry only: Soldeer, the package manager of Foundry, puts `@fhevm/forge` and the packages it needs
in `dependencies/`.

## 1. Create the project

```sh
forge init --empty --no-deps fhe-counter
cd fhe-counter
```

`--no-deps` leaves out the `forge-std` that `forge init` puts in `lib/`: Soldeer installs `forge-std` with the other
packages.

## 2. Configure Forge

Replace `foundry.toml` with:

<!-- consumer-test-soldeer: foundry.toml -->
<!-- generated:
[profile.default]
src = "src"
test = "test"
libs = ["dependencies"]
solc_version = "{{solc}}"
evm_version = "cancun"

[dependencies]
forge-std = "{{forgeStd}}"
"@encrypted-types" = "{{encryptedTypes}}"
"@fhevm-solidity" = "{{solidity}}"
"@fhevm-forge" = "{{version}}"

[soldeer]
remappings_generate = false
-->

```toml
[profile.default]
src = "src"
test = "test"
libs = ["dependencies"]
solc_version = "0.8.24"
evm_version = "cancun"

[dependencies]
forge-std = "1.11.0"
"@encrypted-types" = "0.0.4"
"@fhevm-solidity" = "0.14.9"
"@fhevm-forge" = "0.14.2"

[soldeer]
remappings_generate = false
```

- `[dependencies]` lists the packages that Soldeer installs. On Soldeer, `@fhevm/forge` is `@fhevm-forge`.
- `libs = ["dependencies"]`: Forge reads the `foundry.toml` of `@fhevm-forge`, which remaps `@fhevm/forge/` for you.
- `remappings_generate = false`: the remappings that Soldeer writes put the version of each package in its prefix,
  and the imports don't use it.

## 3. Map the imports

Write `remappings.txt` for the three other packages:

<!-- consumer-test-soldeer: remappings.txt -->
<!-- generated:
forge-std/=dependencies/forge-std-{{forgeStd}}/src/
@fhevm/solidity/=dependencies/@fhevm-solidity-{{solidity}}/
encrypted-types/=dependencies/@encrypted-types-{{encryptedTypes}}/
-->

```text
forge-std/=dependencies/forge-std-1.11.0/src/
@fhevm/solidity/=dependencies/@fhevm-solidity-0.14.9/
encrypted-types/=dependencies/@encrypted-types-0.0.4/
```

## 4. Install the packages

```sh
forge soldeer install
```

Soldeer installs each package into `dependencies/`, and records its version in `soldeer.lock`.

## 5. Build

```sh
forge build
```

With no source yet, Forge prints `Nothing to compile`.

The project has this layout:

<!-- generated:
fhe-counter/
├── dependencies/
│   ├── @encrypted-types-{{encryptedTypes}}/
│   ├── @fhevm-forge-{{version}}/
│   ├── @fhevm-solidity-{{solidity}}/
│   └── forge-std-{{forgeStd}}/
├── script/
├── src/
├── test/
├── foundry.toml
├── remappings.txt
└── soldeer.lock
-->

```text
fhe-counter/
├── dependencies/
│   ├── @encrypted-types-0.0.4/
│   ├── @fhevm-forge-0.14.2/
│   ├── @fhevm-solidity-0.14.9/
│   └── forge-std-1.11.0/
├── script/
├── src/
├── test/
├── foundry.toml
├── remappings.txt
└── soldeer.lock
```

## More on installing

- [Install with forge install](../installation.md#install-with-forge-install): `@fhevm/forge` in `lib/`, as a git
  submodule.
- [Install with npm](../installation.md#install-with-npm): `@fhevm/forge` in `node_modules/`.
- [Check the install](../installation.md#check-the-install), [install a specific
  version](../installation.md#installing-specific-versions), [update](../installation.md#updating), or
  [uninstall](../installation.md#uninstalling).

## Next

[First contract](first-contract.md): write `FHECounter`.
