---
title: Installation
description: Install @fhevm/forge in a Foundry project with Soldeer, forge install, or npm, then update or uninstall it.
---

# Installation

You need [Foundry](https://getfoundry.sh) and a Foundry project. To start a new one:

```sh
forge init --empty my-project
cd my-project
```

Then install with [Soldeer](#install-with-soldeer), [forge install](#install-with-forge-install) or
[npm](#install-with-npm).

## Install with Soldeer

[Soldeer](https://soldeer.xyz) installs each package into `dependencies/`, in a folder named after the package and
its version. On Soldeer, `@fhevm/forge` is `@fhevm-forge`, and the packages it needs are `forge-std`,
`@encrypted-types`, and `@fhevm-solidity`.

### 1. Configure Forge

Replace `foundry.toml` with the following, or merge these keys into your existing file:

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

- `[dependencies]` lists the packages that Soldeer installs.
- `libs = ["dependencies"]`: Forge reads the `foundry.toml` of `@fhevm-forge`, which remaps `@fhevm/forge/` for you.
- `remappings_generate = false`: the remappings that Soldeer writes put the version of each package in its prefix,
  and the imports don't use it.

### 2. Map the imports

Write `remappings.txt` at the root of the project, for the three other packages:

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

### 3. Install the packages

```sh
forge soldeer install
```

Soldeer installs each package into `dependencies/`, and records its version in `soldeer.lock`.

## Install with forge install

### 1. Configure Forge

Replace `foundry.toml` with the following, or merge these keys into your existing file:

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

### 2. Install the packages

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

Run `forge soldeer install` last: it adds `dependencies` to `libs`, and `forge install` writes into the last folder of
`libs`.

The `encrypted-types` git tags don't follow its npm versions: the tag in the command holds the npm version that
`@fhevm/forge` uses.

Forge maps the other imports by itself: `@fhevm/forge` ships its `@fhevm/forge/` remapping, and `forge-std/` and
`encrypted-types/` come from their folders in `lib/`.

These commands use the `forge-std` that `forge init` puts in `lib/forge-std`. If your project has no
`lib/forge-std`, install the version that `@fhevm/forge` is tested with first:

<!-- generated: forge install foundry-rs/forge-std@v{{forgeStd}} -->

```sh
forge install foundry-rs/forge-std@v1.11.0
```

## Install with npm

You also need [Node.js](https://nodejs.org) with npm.

### 1. Install the packages

<!-- generated: npm install @fhevm/forge @fhevm/solidity@^{{solidity}} encrypted-types@^{{encryptedTypes}} "forge-std@git+https://github.com/foundry-rs/forge-std.git#v{{forgeStd}}" -->

```sh
npm install @fhevm/forge @fhevm/solidity@^0.14.9 encrypted-types@^0.0.4 "forge-std@git+https://github.com/foundry-rs/forge-std.git#v1.11.0"
```

### 2. Map the imports

Write `remappings.txt`:

<!-- source: test-consumer/esm/remappings.txt -->

```text
forge-std/=node_modules/forge-std/src/
@fhevm/forge/=node_modules/@fhevm/forge/src/
encrypted-types/=node_modules/encrypted-types/
@fhevm/solidity/=node_modules/@fhevm/solidity/
```

### 3. Configure Forge

Replace `foundry.toml` with the following, or merge these keys into your existing file:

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

## Use it in a test

In each test that encrypts or decrypts, inherit [`TestFhevm`](../reference/testFhevm/) instead of `Test`:

```solidity
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
```

Next, write a first test in the [Quickstart](quickstart.md#6-write-the-test).

## Install a specific version or update

{% tabs %}
{% tab title="Soldeer" %}
Uninstall `@fhevm-forge`, then install the version you want:

<!-- generated:
forge soldeer uninstall @fhevm-forge
forge soldeer install @fhevm-forge~{{version}}
-->

```sh
forge soldeer uninstall @fhevm-forge
forge soldeer install @fhevm-forge~0.14.2
```

The uninstall keeps one version only under `dependencies/`: two versions would give Forge two `@fhevm/forge/`
remappings. The install writes the new version in `[dependencies]` of `foundry.toml`.

To change the `@fhevm/solidity` version, do the same with `@fhevm-solidity`, then update its line in
`remappings.txt`: the folder name `dependencies/@fhevm-solidity-<version>/` holds the version.
{% endtab %}
{% tab title="forge install" %}
Re-run `forge install` with the new tag:

<!-- generated: forge install zama-ai/fhevm-forge@v{{version}} -->

```sh
forge install zama-ai/fhevm-forge@v0.14.2
```

To change the `@fhevm/solidity` version, install it from Soldeer:

<!-- generated: forge soldeer install @fhevm-solidity~{{solidity}} -->

```sh
forge soldeer install @fhevm-solidity~0.14.9
```

Then update its entry in the `remappings` of `foundry.toml`: the folder name `dependencies/@fhevm-solidity-<version>/`
holds the version.
{% endtab %}
{% tab title="npm" %}
<!-- generated: npm install @fhevm/forge@{{version}} -->
```sh
npm install @fhevm/forge@0.14.2
```

Or the latest version:

```sh
npm install @fhevm/forge@latest
```
{% endtab %}
{% endtabs %}

[Compatibility](reference/compatibility.md) lists the Foundry, `solc` and FHEVM protocol versions that each version
supports. The [Changelog](changelog.md) lists what to change in your tests.

## Uninstall

Remove the package. If nothing else in the project uses the other packages, remove them too.

{% tabs %}
{% tab title="Soldeer" %}
```sh
forge soldeer uninstall @fhevm-forge
```

The command removes `@fhevm-forge` from `dependencies/`, `foundry.toml`, and `soldeer.lock`.

The other packages:

```sh
forge soldeer uninstall forge-std
forge soldeer uninstall @encrypted-types
forge soldeer uninstall @fhevm-solidity
```

Then delete their lines in `remappings.txt`.
{% endtab %}
{% tab title="forge install" %}
```sh
forge remove fhevm-forge
```

The other packages:

```sh
forge remove forge-std encrypted-types
forge soldeer uninstall @fhevm-solidity
```

Then delete the `@fhevm/solidity/` entry from the `remappings` of `foundry.toml`.
{% endtab %}
{% tab title="npm" %}
```sh
npm uninstall @fhevm/forge
```

The other packages:

```sh
npm uninstall @fhevm/solidity encrypted-types forge-std
```

Then delete the line of each removed package in `remappings.txt`.
{% endtab %}
{% endtabs %}
