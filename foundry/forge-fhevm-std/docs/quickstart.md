---
title: Quickstart
description: Your first encrypted test with @fhevm/forge, set up with Soldeer.
---

# Quickstart

From an empty folder to a passing encrypted test, with Foundry and its package manager, Soldeer. You need
[Foundry](https://getfoundry.sh).

To use npm instead, follow [Install with npm](installation.md#install-with-npm), then skip to
[step 5](#5-write-the-contract).

## 1. Create the project

```sh
forge init --empty --no-deps hello-fhevm
cd hello-fhevm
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

## 5. Write the contract

`src/Counter.sol` adds an encrypted value to `_count`, and lets anyone decrypt `_count`:

<!-- source: test-consumer/esm/src/Counter.sol -->

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

contract Counter is ZamaEthereumConfig {
    euint32 private _count;

    function getCount() external view returns (euint32) {
        return _count;
    }

    function increment(externalEuint32 inputEuint32, bytes calldata inputProof) external {
        euint32 value = FHE.fromExternal(inputEuint32, inputProof); // verify and import the encrypted input
        _count = FHE.add(_count, value); // add, still encrypted
        FHE.allowThis(_count); // let this contract reuse _count later
        FHE.makePubliclyDecryptable(_count); // let anyone decrypt it
    }
}
```

## 6. Write the test

`test/Counter.t.sol` encrypts 5, sends the encrypted value to `Counter`, and decrypts `_count`:

<!-- source: test-consumer/esm/test/Counter.t.sol -->

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {Counter} from "../src/Counter.sol";

contract CounterTest is TestFhevm {
    Counter internal counter;
    address internal alice = makeAddr("alice");

    function setUp() public override {
        super.setUp();
        counter = new Counter();
    }

    function test_increment() public {
        // 1. Encrypt 5 as Alice, for `counter`: the encrypted input and its proof.
        (externalEuint32 v, bytes memory proof) = encryptUint32(5, address(counter), alice);

        // 2. Send the transaction as Alice. The input was encrypted for her, so she must be the sender.
        vm.prank(alice);
        counter.increment(v, proof);

        // 3. Decrypt the result. This works because the contract called FHE.makePubliclyDecryptable.
        assertEq(decryptPublic(counter.getCount()), 5);
    }
}
```

## 7. Run the test

```sh
forge test
```

You see:

```text
[PASS] test_increment() (gas: ...)
Suite result: ok. 1 passed; 0 failed; 0 skipped
```

## More on installing

- [Install with forge install](installation.md#install-with-forge-install): `@fhevm/forge` in `lib/`, as a git
  submodule.
- [Install with npm](installation.md#install-with-npm): `@fhevm/forge` in `node_modules/`.
- [Check the install](installation.md#check-the-install), [install a specific
  version](installation.md#installing-specific-versions), [update](installation.md#updating), or
  [uninstall](installation.md#uninstalling).

## Learn more

- [Tutorial](tutorial/index.md): the same kind of counter, step by step: who may send an input, who may decrypt a
  value, and how to read an error.
