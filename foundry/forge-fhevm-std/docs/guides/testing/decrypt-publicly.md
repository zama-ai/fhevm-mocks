---
title: Decrypt a public value
description: Decrypt values that a contract made publicly decryptable, and test a contract that checks the KMS proof.
---

# Decrypt a public value

A contract makes a value readable by anyone with `FHE.makePubliclyDecryptable(handle)`. `decryptPublic` reads that value
with no account and no permit. `decryptPublicWithSignatures` also returns the KMS proof, for a contract that checks the
cleartext with `FHE.checkSignatures`.

> [!WARNING]
> The SDK functions of `@fhevm/forge` are internal: `vm.expectRevert` and `vm.prank` cannot target one directly. A test
> that calls `vm.expectRevert(); decryptPublic(handle);` fails.
> [SDK functions and cheatcodes](../../concepts/sdk-functions-and-cheatcodes.md) explains why, and how to write
> the test.

> [!WARNING]
> `decryptPublic` and `decryptPublicWithSignatures` revert with `CleartextErrorHandleNotAllowedForPublicDecryption` when
> a value is not publicly decryptable. To read a value that the contract allowed for one account, use `decrypt`: see
> [Decrypt as a user](decrypt-as-a-user.md).

## Decrypt one value

Pass the handle. The result has the type of the handle: a `uint32` for an `euint32`, an `address` for an `eaddress`.

<!-- source: test/examples/decryptPublic/DecryptPublic.t.sol#one -->

```solidity
function test_decryptOnePublicValue() public {
    // No reader and no permit: the vault made the value publicly decryptable.
    uint32 clear = decryptPublic(vault.eUint32());

    assertEq(clear, 70_000);
    assertEq(decryptPublic(vault.eAddress()), alice);
}
```

Anyone can decrypt a value that a contract made publicly decryptable, with no account and no permit. Here `vault` made
the three values public, so `decryptPublic` returns 70,000 and the address of Alice.
Run the test with
`forge test --match-path test/examples/decryptPublic/DecryptPublic.t.sol --match-test '^test_decryptOnePublicValue\('`.

## Decrypt several values at once

Pass the handles as a `bytes32[]` array. `decryptPublic` returns a `Plaintexts`: the cleartexts, in the order of the
handles.

<!-- source: test/examples/decryptPublic/DecryptPublic.t.sol#array -->

```solidity
function test_decryptSeveralPublicValuesAtOnce() public {
    bytes32[] memory values = new bytes32[](2);
    values[0] = euint8.unwrap(vault.eUint8());
    values[1] = euint32.unwrap(vault.eUint32());

    Plaintexts memory clears = decryptPublic(values);

    assertEq(clears.uint8At(0), 255);
    assertEq(clears.uint32At(1), 70_000);
}
```

Read cleartext `i` with the accessor of its type, such as `uint32At(i)`, or by handle with `plaintext(handle)`.
`decryptPublic` also takes two to five handles as arguments, or `abi.encode` of the handles. Run the test with
`forge test --match-path test/examples/decryptPublic/DecryptPublic.t.sol --match-test '^test_decryptSeveralPublicValuesAtOnce\('`.

## Test a contract that checks the proof

On a real network, the decryption happens off-chain. The contract receives the cleartext from a caller, so it checks the
cleartext with `FHE.checkSignatures(handles, cleartexts, decryptionProof)`. That call reverts unless the KMS signed
these cleartexts for these handles. In a test, `decryptPublicWithSignatures` returns the cleartext and the proof, as
the relayer does.

<!-- source: test/examples/decryptPublic/PublicDecryptionProof.t.sol#reveal -->

```solidity
/// A sealed bid that anyone can reveal, once its cleartext comes with a valid KMS proof.
contract SealedBid is ZamaEthereumConfig {
    euint32 public bid;
    uint32 public revealedBid;

    function placeBid(externalEuint32 encryptedBid, bytes calldata inputProof) external {
        bid = FHE.fromExternal(encryptedBid, inputProof);
        FHE.allowThis(bid);
        FHE.makePubliclyDecryptable(bid);
    }

    function reveal(uint32 clearBid, bytes calldata decryptionProof) external {
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = euint32.unwrap(bid);
        // Reverts unless the KMS signed `clearBid` as the cleartext of `bid`.
        FHE.checkSignatures(handles, abi.encode(clearBid), decryptionProof);
        revealedBid = clearBid;
    }
}

contract SealedBidTest is TestFhevm {
    SealedBid internal auction;

    function setUp() public virtual override {
        super.setUp();
        auction = new SealedBid();
        address bidder = makeAddr("bidder");
        (externalEuint32 encryptedBid, bytes memory inputProof) = encryptUint32(1_000, address(auction), bidder);
        vm.prank(bidder);
        auction.placeBid(encryptedBid, inputProof);
    }

    function test_revealWithTheProof() public {
        // What the relayer returns off-chain: the cleartext and the KMS proof.
        (uint32 clearBid, bytes memory decryptionProof) = decryptPublicWithSignatures(auction.bid());

        auction.reveal(clearBid, decryptionProof);

        assertEq(auction.revealedBid(), 1_000);
    }
}
```

`SealedBid` calls `FHE.checkSignatures` in `reveal`, with the handle as a one-element `bytes32[]` and
`abi.encode(clearBid)`. Run the test with
`forge test --match-path test/examples/decryptPublic/PublicDecryptionProof.t.sol --match-test '^test_revealWithTheProof\('`.

For several values, the `Plaintexts` gives the first two arguments of `FHE.checkSignatures`: `handles()` and
`abiEncoded()`.

<!-- source: test/examples/decryptPublic/DecryptPublic.t.sol#checkSignatures -->

```solidity
function test_checkAPublicDecryptionInTheDapp() public {
    bytes32[] memory values = new bytes32[](2);
    values[0] = euint8.unwrap(vault.eUint8());
    values[1] = euint32.unwrap(vault.eUint32());

    (Plaintexts memory clears, bytes memory decryptionProof) = decryptPublicWithSignatures(values);
    assertEq(clears.uint8At(0), 255);
    assertEq(clears.uint32At(1), 70_000);

    // The three arguments of FHE.checkSignatures, as the dApp receives them.
    vault.verify(clears.handles(), clears.abiEncoded(), decryptionProof);
}
```

`vault.verify` calls `FHE.checkSignatures` with its three arguments. Run the test with
`forge test --match-path test/examples/decryptPublic/DecryptPublic.t.sol --match-test '^test_checkAPublicDecryptionInTheDapp\('`.

To test that the contract rejects a wrong cleartext, change the cleartext and expect a revert:

<!-- source: test/examples/decryptPublic/PublicDecryptionProof.t.sol#forged -->

```solidity
function test_aForgedCleartextIsRejected() public {
    (uint32 clearBid, bytes memory decryptionProof) = decryptPublicWithSignatures(auction.bid());

    // The proof signs 1000, not 1: FHE.checkSignatures reverts.
    vm.expectRevert();
    auction.reveal(clearBid - 999, decryptionProof);
}
```

The proof binds the cleartext: `FHE.checkSignatures` rejects any other value. Here the bid is 1,000, and the test sends
1.
Run the test with
`forge test --match-path test/examples/decryptPublic/PublicDecryptionProof.t.sol --match-test '^test_aForgedCleartextIsRejected\('`.

## Learn more

- [Public decryption](../../tutorial/public-decryption.md), in the tutorial: make a counter public.
- [Handles, inputs and the ACL](../../concepts/handles-inputs-and-the-acl.md): who may read a value, and why.
- The [API reference](../../../reference/) lists every form of `decryptPublic` and `decryptPublicWithSignatures`, and
  the accessors of `Plaintexts`.
- [Public decryption](https://docs.zama.org/protocol/solidity-guides/smart-contract/oracle), in the protocol docs.
