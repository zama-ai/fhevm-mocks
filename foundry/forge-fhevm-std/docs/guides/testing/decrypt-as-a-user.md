---
title: Decrypt as a user
description: Decrypt values that a contract allowed an account to read, as that account or as its delegate.
---

# Decrypt as a user

A contract lets an account read a value with `FHE.allow(handle, account)`. `decrypt` reads the value as that account,
through the contract, and returns the cleartext. The contract must also be allowed on the value, for example with
`FHE.allowThis(handle)`.

> [!NOTE]
> `decrypt` reverts when the reader or the contract is not allowed. For a public value, use [`decryptPublic`](decrypt-publicly.md).

To expect that revert, wrap `decrypt` in an external function: see
[Expect a revert from an SDK call](test-permissions-and-reverts.md#expect-a-revert-from-an-sdk-call).

The examples share one setup: before each test, Alice stores three values in `vault`, which allows her to decrypt
them: 255 as an `euint8`, 70,000 as an `euint32`, and her address as an `eaddress`.

## Decrypt by wallet label

Pass the label of the reader's wallet. The label `"alice"` is the account of `makeAddrAndKey("alice")`.

<!-- source: test/examples/decrypt/Decrypt.t.sol#byLabel -->

```solidity
function test_decryptAsALabeledWallet() public {
    uint32 clear = decrypt(vault.eUint32(), address(vault), "alice");

    assertEq(clear, 70_000);
}
```

The result has the handle's type: a `uint32` for an `euint32`.

## Decrypt with a private key

Pass the reader's private key, or a forge `Wallet`'s `wallet.privateKey`. Each call signs a new permit for the
contract, valid for one day.

<!-- source: test/examples/decrypt/Decrypt.t.sol#byKey -->

```solidity
function test_decryptWithAPrivateKey() public {
    uint8 clear = decrypt(vault.eUint8(), address(vault), aliceKey);

    assertEq(clear, 255);
}
```

## Decrypt with a keypair and a permit

To reuse one permit for many reads, build it yourself:

1. Generate a transport keypair with `generateTransportKeypair`.
2. Sign a permit with `signLegacyDecryptionPermit`: the signer's key, the keypair, the contracts, a start time, and a
   duration.
3. Pass the keypair and the permit to `decrypt`.

<!-- source: test/examples/decrypt/Decrypt.t.sol#byPermit -->

```solidity
function test_decryptWithAKeypairAndAPermit() public {
    TransportKeypair memory keypair = generateTransportKeypair();
    address[] memory contracts = new address[](1);
    contracts[0] = address(vault);

    SignedDecryptionPermit memory permit =
        signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 7 days);

    assertEq(decrypt(vault.eUint8(), address(vault), keypair, permit), 255);
    assertEq(decrypt(vault.eAddress(), address(vault), keypair, permit), alice);
}
```

The duration is in seconds and must be a whole number of days, from 1 to 365. `decrypt` reverts when the keypair is
not the one the permit names.

## Decrypt as a delegate

An account can let another account read its values through one contract. The owner first calls
`delegateForUserDecryption` on the ACL, through the `IACL` interface from `@fhevm/forge/interfaces/IACL.sol`. The
delegate then signs the permit and passes the delegator's address as the last argument of `signLegacyDecryptionPermit`.
Without the delegation, `decrypt` reverts.

<!-- source: test/examples/decrypt/Decrypt.t.sol#delegated -->

```solidity
function test_decryptAsADelegate() public {
    (address bob, uint256 bobKey) = makeAddrAndKey("bob");

    // Read the ACL address before the prank: `fhevm.protocol()` is a call, and would take it.
    IACL acl = IACL(fhevm.protocol().acl);
    vm.prank(alice);
    acl.delegateForUserDecryption(bob, address(vault), uint64(block.timestamp + 1 days));

    TransportKeypair memory keypair = generateTransportKeypair();
    address[] memory contracts = new address[](1);
    contracts[0] = address(vault);

    SignedDecryptionPermit memory permit =
        signLegacyDecryptionPermit(bobKey, keypair, contracts, block.timestamp, 1 days, alice);

    assertEq(decrypt(vault.eUint32(), address(vault), keypair, permit), 70_000);
}
```

When the delegator is a contract, such as a smart wallet, the contract delegates with `FHE.delegateUserDecryption`.
Here `smartWallet` is a `SmartWalletWithDelegation` that Bob owns. The wallet sent the increment, so `counter` allowed
the wallet, not Bob, on the count.

<!-- source: test/examples/DelegatedUserDecryption.t.sol#walletDelegates -->

```solidity
function _delegate(address delegateAddress) private {
    vm.prank(bob);
    smartWallet.delegateUserDecryption(delegateAddress, address(counter), uint64(block.timestamp + 100 + 86400));
}

function _readAsDelegate(euint32 value, uint256 delegateKey) private returns (uint32) {
    TransportKeypair memory keypair = generateTransportKeypair();
    address[] memory contracts = new address[](1);
    contracts[0] = address(counter);
    SignedDecryptionPermit memory permit =
        signLegacyDecryptionPermit(delegateKey, keypair, contracts, block.timestamp, 1 days, address(smartWallet));
    return decrypt(value, address(counter), keypair, permit);
}

function test_ownerDelegatesHisOwnEoa() public {
    _delegate(bob);
    assertEq(_readAsDelegate(counter.getCount(), bobKey), 7);
}
```

## Decrypt several values at once

Pass the handles as a `bytes32[]` array. `decrypt` returns a `Plaintexts`: the cleartexts, in the order of the handles.

<!-- source: test/examples/decrypt/Decrypt.t.sol#array -->

```solidity
function test_decryptSeveralValuesAtOnce() public {
    bytes32[] memory values = new bytes32[](2);
    values[0] = euint8.unwrap(vault.eUint8());
    values[1] = euint32.unwrap(vault.eUint32());

    Plaintexts memory clears = decrypt(values, address(vault), aliceKey);

    assertEq(clears.uint8At(0), 255);
    assertEq(clears.uint32At(1), 70_000);
}
```

Read cleartext `i` with its type's accessor, such as `uint8At(i)` or `addressAt(i)`, or by handle with
`plaintext(handle)`. An accessor of another type reverts with `TypeMismatch`.

For two to five values, pass the handles as arguments:

<!-- source: test/examples/decrypt/Decrypt.t.sol#positional -->

```solidity
function test_decryptTwoToFiveValues() public {
    Plaintexts memory clears =
        decrypt(euint8.unwrap(vault.eUint8()), eaddress.unwrap(vault.eAddress()), address(vault), "alice");

    assertEq(clears.uint8At(0), 255);
    assertEq(clears.addressAt(1), alice);
}
```

`decrypt` also takes `abi.encode` of the handles. Every form takes a wallet label, a private key, or a keypair and a
permit.

## Learn more

- [Read values without permission](read-values-without-permission.md): check a result whatever the ACL says.
- [User decryption](../../../reference/decrypt/): every form of `decrypt`, and
  [`signLegacyDecryptionPermit`](../../../reference/decrypt/signLegacyDecryptionPermit).
- [Decrypted values](../../../reference/plaintexts/): the `Plaintexts` accessors.
- [Access Control List](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl)
