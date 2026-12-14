---
title: Public decryption
description: Make _count of RevealableFHECounter publicly decryptable, and read _count with decryptPublic.
---

# Make `_count` public

`FHECounter` lets only the last sender decrypt `_count`. With `FHE.makePubliclyDecryptable`, a contract lets anyone
decrypt a value, with no account and no permit.

> [!WARNING]
> `FHE.makePubliclyDecryptable` can't be undone: once public, a value stays public.

## Extend `FHECounter`

Write `src/RevealableFHECounter.sol`, which adds one function to `FHECounter`:

<!-- source: test-consumer/esm/src/RevealableFHECounter.sol -->

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";

import {FHECounter} from "./FHECounter.sol";

contract RevealableFHECounter is FHECounter {
    function revealCount() external {
        FHE.makePubliclyDecryptable(_count);
    }
}
```

In a real contract, restrict `revealCount`, for example to the owner of the contract.

## Test the reveal

Write `test/RevealableFHECounter.t.sol`:

<!-- source: test-consumer/esm/test/RevealableFHECounter.t.sol -->

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {RevealableFHECounter} from "../src/RevealableFHECounter.sol";

contract RevealableFHECounterTest is TestFhevm {
    RevealableFHECounter internal counter;
    address internal alice = makeAddr("alice");

    function setUp() public override {
        super.setUp();
        counter = new RevealableFHECounter();
        (externalEuint32 encryptedAmount, bytes memory inputProof) = encryptUint32(5, address(counter), alice);
        vm.prank(alice);
        counter.increment(encryptedAmount, inputProof);
    }

    function test_anyoneReadsTheRevealedCount() public {
        counter.revealCount();

        assertEq(decryptPublic(counter.getCount()), 5);
    }
}
```

`decryptPublic` takes only the handle, and reverts if the value isn't publicly decryptable.

Run the test:

```sh
forge test --match-path test/RevealableFHECounter.t.sol
```

You see:

```text
[PASS] test_anyoneReadsTheRevealedCount() (gas: ...)
Suite result: ok. 1 passed; 0 failed; 0 skipped
```

## Learn more

- [Decrypt a public value](../guides/testing/decrypt-publicly.md): test a contract that checks the decryption with
  `FHE.checkSignatures`.
- [Public Decryption](https://docs.zama.org/protocol/solidity-guides/smart-contract/oracle): how a contract requests and checks it on a network.

## Next

[Reading an error](reading-an-error.md): the two errors that a new FHEVM test meets most often.
