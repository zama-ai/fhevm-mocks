---
title: Installation
description: Install @fhevm/forge in a Foundry project with forge install, Soldeer, or npm, and install a given version, update, and uninstall.
---

# Installation

Three ways install `@fhevm/forge`: forge install, Soldeer, and npm. Each one also installs the Solidity packages that
`@fhevm/forge` needs, and writes the `remappings.txt` that tells Forge where each import lives.

| Method | Installs into |
| --- | --- |
| [forge install](#install-with-forge-install) | `lib/` |
| [Soldeer](#install-with-soldeer) | `dependencies/` |
| [npm](#install-with-npm) | `node_modules/` |

You need [Foundry](https://getfoundry.sh). The npm method also needs [Node.js](https://nodejs.org) with npm.

## Install with forge install

> **Not available for this version yet.** The forge install packages come from the repository
> [zama-ai/fhevm-forge](https://github.com/zama-ai/fhevm-forge), one release branch per version line, and the branch of
> this version is not published yet. Use npm.

The steps install `@fhevm/forge`, `forge-std` and `encrypted-types` with forge install into `lib/`, and
`@fhevm/solidity` with Soldeer into `dependencies/`, because `@fhevm/solidity` is published on Soldeer, not as a git
repository that forge install reads.

1. Write `foundry.toml`:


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

2. Install `forge-std` and `encrypted-types`:

   <!-- generated:
   forge install foundry-rs/forge-std@v{{forgeStd}}
   forge install confidential-token-association/encrypted-types@{{encryptedTypesTag}}
   -->

   ```sh
   forge install foundry-rs/forge-std@v1.11.0
   forge install confidential-token-association/encrypted-types@v0.4.0
   ```

   The tags of `encrypted-types` do not follow the npm versions: the command names the tag that holds the npm
   version that `@fhevm/forge` uses.

3. Install `@fhevm/forge`:

   <!-- generated: forge install fhevm-forge=zama-ai/fhevm-forge@v{{version}} -->

   ```sh
   forge install fhevm-forge=zama-ai/fhevm-forge@v0.14.1
   ```

4. Install `@fhevm/solidity` from Soldeer, last:

   <!-- generated: forge soldeer install @fhevm-solidity~{{solidity}} -->

   ```sh
   forge soldeer install @fhevm-solidity~0.13.4
   ```

   forge install writes into the last folder of `libs`, and `forge soldeer install` adds `dependencies` to `libs`.
   So run every forge install before `forge soldeer install`.

5. Write `remappings.txt`:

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

   Keep one `encrypted-types/` remapping: `@fhevm/solidity` and `@fhevm/forge` must read the same
   `EncryptedTypes.sol`, or the two libraries see two incompatible `euint32` types.

## Install with Soldeer

> **Not available yet.** `@fhevm/forge` is not published on [Soldeer](https://soldeer.xyz) yet. Use npm.

Two of the packages that `@fhevm/forge` needs are on Soldeer already: `forge-std` and `@fhevm/solidity`, as
`@fhevm-solidity`. `encrypted-types` is not, and installs with forge install, as in
[Install with forge install](#install-with-forge-install), step 2.

## Install with npm

1. Install the packages, from the root of your Foundry project:

   <!-- generated: npm install @fhevm/forge @fhevm/solidity@^{{solidity}} encrypted-types@^{{encryptedTypes}} "forge-std@git+https://github.com/foundry-rs/forge-std.git#v{{forgeStd}}" -->

   ```sh
   npm install @fhevm/forge @fhevm/solidity@^0.13.4 encrypted-types@^0.0.4 "forge-std@git+https://github.com/foundry-rs/forge-std.git#v1.11.0"
   ```

2. Write `remappings.txt` at the root of the project:

   <!-- source: test-consumer/esm/remappings.txt -->

   ```text
   forge-std/=node_modules/forge-std/src/
   @fhevm/forge/=node_modules/@fhevm/forge/src/
   encrypted-types/=node_modules/encrypted-types/
   @fhevm/solidity/=node_modules/@fhevm/solidity/
   ```

3. Set the compiler and the EVM version in `foundry.toml`:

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

## Installing specific versions

<!-- generated: npm install @fhevm/forge@{{version}} -->

```sh
npm install @fhevm/forge@0.14.1
```

With forge install, name the tag of the version, `v` followed by the version, as step 3 of
[Install with forge install](#install-with-forge-install) does.

The [compatibility page](reference/compatibility.md) lists the versions of Foundry, `solc`, and the FHEVM protocol
that each version of `@fhevm/forge` supports.

## Updating

```sh
npm install @fhevm/forge@latest
```

With forge install, install the tag of the new version, as in
[Installing specific versions](#installing-specific-versions).

## Uninstalling

Uninstall with the method that installed `@fhevm/forge`, then delete the `@fhevm/forge/` line of `remappings.txt`.

### Uninstall a forge install

1. Remove `@fhevm/forge` from `lib/`:

   ```sh
   forge remove fhevm-forge
   ```

2. If nothing else in the project imports them, remove the other packages that the install added:

   ```sh
   forge remove forge-std encrypted-types
   forge soldeer uninstall @fhevm-solidity
   ```

   Then delete their lines of `remappings.txt`.

### Uninstall a Soldeer install

`@fhevm/forge` is not published on Soldeer yet. To remove `@fhevm/solidity`, which Soldeer installs:

```sh
forge soldeer uninstall @fhevm-solidity
```

### Uninstall an npm install

```sh
npm uninstall @fhevm/forge
```
