---
title: Quickstart
description: Your first encrypted test with @fhevm/forge, set up with forge install and Soldeer.
---

# Quickstart

From an empty folder to a passing encrypted test, with Foundry's own tools: forge install and Soldeer. You need
[Foundry](https://getfoundry.sh).

> **forge install of `@fhevm/forge` is not available for this version yet.** Until then, install with npm, as
> [Install with npm](installation.md#install-with-npm) shows, then continue at step 5.

## 1. Create the project

```sh
forge init --empty hello-fhevm
cd hello-fhevm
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

forge install puts `forge-std`, `encrypted-types` and `@fhevm/forge` in `lib/`. Soldeer puts `@fhevm/solidity` in
`dependencies/`. Run the Soldeer install last: Soldeer adds `dependencies` to `libs`, and forge install writes into the
last folder of `libs`.

<!-- generated:
forge install foundry-rs/forge-std@v{{forgeStd}}
forge install confidential-token-association/encrypted-types@{{encryptedTypesTag}}
forge install fhevm-forge=zama-ai/fhevm-forge@v{{version}}
forge soldeer install @fhevm-solidity~{{solidity}}
-->

```sh
forge install foundry-rs/forge-std@v1.11.0
forge install confidential-token-association/encrypted-types@v0.4.0
forge install fhevm-forge=zama-ai/fhevm-forge@v0.14.1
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

Keep one `encrypted-types/` line: `@fhevm/solidity` and `@fhevm/forge` must read the same `EncryptedTypes.sol`.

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

## Learn more

- [Installation](installation.md): the three install methods, and how to update and uninstall.
- The [tutorial](tutorial/index.md) builds the same kind of counter step by step, and explains each call: who may send
  an encrypted input, who may decrypt a value, and how to read an error.
