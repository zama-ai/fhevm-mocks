---
title: Public decryption
description: Make _count of RevealableFHECounter publicly decryptable, and read _count with decryptPublic.
---

# Make `_count` public

In `FHECounter`, each call to `increment` or `decrement` stores a new encrypted value in `_count`, and allows only the
sender of that call to decrypt the new `_count`. A contract can also make a value accessible to everyone, with
`FHE.makePubliclyDecryptable`: after that call, anyone can decrypt the value, with no account and no permit.

> [!WARNING]
> Nobody can undo `FHE.makePubliclyDecryptable`: once public, a value stays public.

## Extend `FHECounter`

Write `src/RevealableFHECounter.sol`. The contract inherits `FHECounter`, and adds one function:

<!-- source: test-consumer/esm/src/RevealableFHECounter.sol -->

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";

import {FHECounter} from "./FHECounter.sol";

/// `FHECounter`, with a function that makes `_count` public.
contract RevealableFHECounter is FHECounter {
    /// Makes `_count` publicly decryptable: anyone can then read `_count`, and nobody can undo the call.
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

        // No account and no permit: `_count` is public now.
        assertEq(decryptPublic(counter.getCount()), 5);
    }
}
```

`decryptPublic` takes only the handle. The call reverts when the contract never made the value publicly decryptable.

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

- On a real network, the decryption happens off-chain, and the check happens on-chain: a contract that receives a
  decrypted value verifies the value with `FHE.checkSignatures`. To test that check, use
  `decryptPublicWithSignatures`: the [API reference](../../reference/) shows a contract that verifies the proof.
- [Public decryption](https://docs.zama.org/protocol/solidity-guides/smart-contract/oracle), in the protocol docs.

## Next

[Reading an error](reading-an-error.md): the two errors that a new FHEVM test meets most often.
