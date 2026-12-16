---
title: Decrypt a public value
description: Decrypt values that a contract made publicly decryptable, and test a contract that checks the KMS proof.
---

# Decrypt a public value

A contract makes a value readable by anyone with `FHE.makePubliclyDecryptable(handle)`. `decryptPublic` reads that value
with no account and no permit. `decryptPublicWithSignatures` also returns the KMS proof, for a contract that checks the
cleartext with `FHE.checkSignatures`.

> [!WARNING]
> Both revert with `CleartextErrorHandleNotAllowedForPublicDecryption` on a value that is not public. For a value allowed to one account, use [`decrypt`](decrypt-as-a-user.md).

To expect that revert, wrap the call in an external function: see
[Expect a revert from an SDK call](test-permissions-and-reverts.md#expect-a-revert-from-an-sdk-call).

## Decrypt one value

Pass the handle. The result has the handle's type: a `uint32` for an `euint32`, an `address` for an `eaddress`.

<!-- source: test/examples/decryptPublic/DecryptPublic.t.sol#one -->

```solidity
function test_decryptOnePublicValue() public {
    uint32 clear = decryptPublic(vault.eUint32());

    assertEq(clear, 70_000);
    assertEq(decryptPublic(vault.eAddress()), alice);
}
```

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

Read cleartext `i` with its type's accessor, such as `uint32At(i)`, or by handle with `plaintext(handle)`.
`decryptPublic` also takes two to five handles as arguments, or `abi.encode` of the handles.

## Test a contract that checks the proof

On a real network, the decryption happens off-chain, and the contract receives the cleartext from a caller. The
contract checks it with `FHE.checkSignatures(handles, cleartexts, decryptionProof)`, which reverts unless the KMS signed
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
        (uint32 clearBid, bytes memory decryptionProof) = decryptPublicWithSignatures(auction.bid());

        auction.reveal(clearBid, decryptionProof);

        assertEq(auction.revealedBid(), 1_000);
    }
}
```

For several values, the `Plaintexts`'s `handles()` and `abiEncoded()` give the first two arguments of
`FHE.checkSignatures`. Here `vault.verify` passes its three arguments to `FHE.checkSignatures`.

<!-- source: test/examples/decryptPublic/DecryptPublic.t.sol#checkSignatures -->

```solidity
function test_checkAPublicDecryptionInTheDapp() public {
    bytes32[] memory values = new bytes32[](2);
    values[0] = euint8.unwrap(vault.eUint8());
    values[1] = euint32.unwrap(vault.eUint32());

    (Plaintexts memory clears, bytes memory decryptionProof) = decryptPublicWithSignatures(values);
    assertEq(clears.uint8At(0), 255);
    assertEq(clears.uint32At(1), 70_000);

    vault.verify(clears.handles(), clears.abiEncoded(), decryptionProof);
}
```

To test that the contract rejects a wrong cleartext, change the cleartext and expect a revert:

<!-- source: test/examples/decryptPublic/PublicDecryptionProof.t.sol#forged -->

```solidity
function test_aForgedCleartextIsRejected() public {
    (uint32 clearBid, bytes memory decryptionProof) = decryptPublicWithSignatures(auction.bid());

    // The proof signs 1000, not 1.
    vm.expectRevert();
    auction.reveal(clearBid - 999, decryptionProof);
}
```

## Learn more

- [Public decryption](../../../reference/decryptPublic/): every form of `decryptPublic` and
  `decryptPublicWithSignatures`.
- [Decrypted values](../../../reference/plaintexts/): the `Plaintexts` accessors.
- [Handles, inputs and the ACL](../../concepts/handles-inputs-and-the-acl.md)
- [Public Decryption](https://docs.zama.org/protocol/solidity-guides/smart-contract/oracle): how a contract requests and checks it on a network.
