---
title: Installation
description: Install @fhevm/forge in a Foundry project with forge install, Soldeer, or npm, and install a given version, update, and uninstall.
---

# Installation

Three ways install `@fhevm/forge`: forge install, Soldeer, and npm. Each one also installs the Solidity packages that
`@fhevm/forge` needs.

| Method | Installs into |
| --- | --- |
| [forge install](#install-with-forge-install) | `lib/` |
| [Soldeer](#install-with-soldeer) | `dependencies/` |
| [npm](#install-with-npm) | `node_modules/` |

You need [Foundry](https://getfoundry.sh). Check that it is installed:

```sh
forge --version
```

The npm method also needs [Node.js](https://nodejs.org) with npm. Check that they are installed:

```sh
node --version
npm --version
```

Each method below starts from a Foundry project, such as one made by `forge init`. After the install,
[check the install](#check-the-install).

## Install with forge install

1. In `foundry.toml`, set these keys and sections. Keep the other keys of your project:

   <!-- consumer-test-forge: foundry.toml -->
   <!-- generated:
   [profile.default]
   src = "src"
   test = "test"
   libs = ["lib"]
   solc_version = "{{solc}}"
   evm_version = "cancun"
   remappings = ["@fhevm/solidity/=dependencies/@fhevm-solidity-{{solidity}}/"]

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
   remappings = ["@fhevm/solidity/=dependencies/@fhevm-solidity-0.14.9/"]

   [dependencies]

   [soldeer]
   remappings_generate = false
   ```

   The `[dependencies]` and `[soldeer]` tables stop Soldeer from prompting and from writing a `remappings.txt`.

2. Install the packages (in this order):

   <!-- generated:
   forge install confidential-token-association/encrypted-types@{{encryptedTypesTag}}
   forge install zama-ai/fhevm-forge@v{{version}}
   forge soldeer install @fhevm-solidity~{{solidity}}
   -->

   ```sh
   forge install confidential-token-association/encrypted-types@v0.4.0
   forge install zama-ai/fhevm-forge@v0.14.2
   forge soldeer install @fhevm-solidity~0.14.9
   ```

   Run `forge soldeer install` last: it adds `dependencies` to `libs`, and `forge install` writes into the last
   folder of `libs`. The `encrypted-types` git tags don't follow its npm versions: the tag in the command holds the
   npm version that `@fhevm/forge` uses.

   Forge maps the other imports by itself: `@fhevm/forge` ships its `@fhevm/forge/` remapping, and `forge-std/` and
   `encrypted-types/` come from their folders in `lib/`.

   These commands use the `forge-std` that `forge init` puts in `lib/forge-std`. If your project has no
   `lib/forge-std`, install the version that `@fhevm/forge` is tested with first:

   <!-- generated: forge install foundry-rs/forge-std@v{{forgeStd}} -->

   ```sh
   forge install foundry-rs/forge-std@v1.11.0
   ```

3. In each test that encrypts or decrypts, inherit `TestFhevm` instead of `Test`:

   ```solidity
   import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
   ```

## Install with Soldeer

[Soldeer](https://soldeer.xyz) installs each package into `dependencies/`, in a folder named after the package and
its version. On Soldeer, `@fhevm/forge` is `@fhevm-forge`, and the packages it needs are `forge-std`,
`@encrypted-types`, and `@fhevm-solidity`.

1. In `foundry.toml`, set these keys and sections. Keep the other keys of your project:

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

   - `libs = ["dependencies"]`: Forge reads the `foundry.toml` of `@fhevm-forge`, which remaps `@fhevm/forge/` for
     you.
   - `remappings_generate = false`: the remappings that Soldeer writes put the version of each package in its
     prefix, and the imports don't use it.

2. Write `remappings.txt` at the root of the project, for the three other packages:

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

3. Install the packages:

   ```sh
   forge soldeer install
   ```

4. In each test that encrypts or decrypts, inherit `TestFhevm` instead of `Test`:

   ```solidity
   import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
   ```

## Install with npm

1. Install the packages, from the root of your Foundry project:

   <!-- generated: npm install @fhevm/forge @fhevm/solidity@^{{solidity}} encrypted-types@^{{encryptedTypes}} "forge-std@git+https://github.com/foundry-rs/forge-std.git#v{{forgeStd}}" -->

   ```sh
   npm install @fhevm/forge @fhevm/solidity@^0.14.9 encrypted-types@^0.0.4 "forge-std@git+https://github.com/foundry-rs/forge-std.git#v1.11.0"
   ```

2. Write `remappings.txt` at the root of the project:

   <!-- source: test-consumer/esm/remappings.txt -->

   ```text
   forge-std/=node_modules/forge-std/src/
   @fhevm/forge/=node_modules/@fhevm/forge/src/
   encrypted-types/=node_modules/encrypted-types/
   @fhevm/solidity/=node_modules/@fhevm/solidity/
   ```

3. In `foundry.toml`, set these keys. Keep the other keys of your project:

   <!-- generated:
   [profile.default]
   src = "src"
   test = "test"
   libs = []
   solc_version = "{{solc}}"
   evm_version = "cancun"
   -->

   ```toml
   [profile.default]
   src = "src"
   test = "test"
   libs = []
   solc_version = "0.8.24"
   evm_version = "cancun"
   ```

4. In each test that encrypts or decrypts, inherit `TestFhevm` instead of `Test`:

   ```solidity
   import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
   ```

## Check the install

1. List the remappings:

   ```sh
   forge remappings
   ```

   The list holds each of these prefixes once: `forge-std/`, `@fhevm/forge/`, `@fhevm/solidity/`, and
   `encrypted-types/`. It can hold other lines too.

2. Compile the project:

   ```sh
   forge build
   ```

## Installing specific versions

<!-- generated: npm install @fhevm/forge@{{version}} -->

```sh
npm install @fhevm/forge@0.14.2
```

With forge install, name the tag of the version, `v` followed by the version, as step 2 of
[Install with forge install](#install-with-forge-install) does.

With Soldeer, name the version after `~`. The command also writes it in `[dependencies]` of `foundry.toml`:

<!-- generated: forge soldeer install @fhevm-forge~{{version}} -->

```sh
forge soldeer install @fhevm-forge~0.14.2
```

## Updating

```sh
npm install @fhevm/forge@latest
```

With forge install, install the tag of the new version, as in
[Installing specific versions](#installing-specific-versions).

With Soldeer, uninstall `@fhevm-forge` first, so that `dependencies/` holds one version of it only, then install the
new version:

<!-- generated:
forge soldeer uninstall @fhevm-forge
forge soldeer install @fhevm-forge~{{version}}
-->

```sh
forge soldeer uninstall @fhevm-forge
forge soldeer install @fhevm-forge~0.14.2
```

## Uninstalling

Uninstall with the method that installed `@fhevm/forge`. After an npm install, also delete the `@fhevm/forge/` line
of `remappings.txt`.

### Uninstall a forge install

1. Remove `@fhevm/forge` from `lib/`:

   ```sh
   forge remove fhevm-forge
   ```

   `forge remove` refuses a package that is installed but not committed yet. Commit the install first, or add
   `--force`.

2. If nothing else in the project imports them, remove the other packages that the install added:

   ```sh
   forge remove forge-std encrypted-types
   forge soldeer uninstall @fhevm-solidity
   ```

   Then delete the `@fhevm/solidity/` entry from `foundry.toml`.

### Uninstall a Soldeer install

1. Remove `@fhevm-forge` from `dependencies/`, `foundry.toml`, and `soldeer.lock`:

   ```sh
   forge soldeer uninstall @fhevm-forge
   ```

2. If nothing else in the project imports them, remove the other packages that the install added:

   ```sh
   forge soldeer uninstall forge-std
   forge soldeer uninstall @encrypted-types
   forge soldeer uninstall @fhevm-solidity
   ```

   Then delete their lines from `remappings.txt`.

### Uninstall an npm install

```sh
npm uninstall @fhevm/forge
```
