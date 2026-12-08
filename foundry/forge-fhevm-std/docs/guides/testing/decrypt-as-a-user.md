---
title: Decrypt as a user
description: Decrypt values that a contract allowed an account to read, as that account or as its delegate.
---

# Decrypt as a user

A contract lets an account read a value with `FHE.allow(handle, account)`. `decrypt` reads the value as that account,
through the contract, and returns the cleartext. The contract must also be allowed on the value, as
`FHE.allowThis(handle)` does.

> [!WARNING]
> The SDK functions of `@fhevm/forge` are internal: `vm.expectRevert` and `vm.prank` cannot target one directly. A test
> that calls `vm.expectRevert(); decryptPublic(handle);` fails.
> [SDK functions and cheatcodes](../../concepts/sdk-functions-and-cheatcodes.md) explains why, and how to write
> the test.

> [!NOTE]
> `decrypt` reverts when the reader or the contract is not allowed on the value. For a value that the contract made
> publicly decryptable, use `decryptPublic`: see [Decrypt a public value](decrypt-publicly.md).

The examples on this page share one setup: before each test, Alice stores three values in `vault`, and `vault` allows
Alice to decrypt the three values: 255 as an `euint8`, 70,000 as an `euint32`, and her address as an `eaddress`.

## Decrypt by wallet label

Pass the label of the reader's wallet. The label `"alice"` is the account of `makeAddrAndKey("alice")`.

<!-- source: test/examples/decrypt/Decrypt.t.sol#byLabel -->

```solidity
function test_decryptAsALabelledWallet() public {
    // "alice" is the wallet of makeAddrAndKey("alice"): the account the vault allowed.
    uint32 clear = decrypt(vault.eUint32(), address(vault), "alice");

    assertEq(clear, 70_000);
}
```

The result has the type of the handle: a `uint32` for an `euint32`. Run the test with
`forge test --match-path test/examples/decrypt/Decrypt.t.sol --match-test '^test_decryptAsALabelledWallet\('`.

## Decrypt with a private key

Pass the private key of the reader. Each call signs a new permit for the contract, valid for one day.

<!-- source: test/examples/decrypt/Decrypt.t.sol#byKey -->

```solidity
function test_decryptWithAPrivateKey() public {
    uint8 clear = decrypt(vault.eUint8(), address(vault), aliceKey);

    assertEq(clear, 255);
}
```

A forge `Wallet` works the same way: pass `wallet.privateKey`. Run the test with
`forge test --match-path test/examples/decrypt/Decrypt.t.sol --match-test '^test_decryptWithAPrivateKey\('`.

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

    // One permit, valid for 7 days, for every value of these contracts that alice may read.
    SignedDecryptionPermit memory permit =
        signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 7 days);

    assertEq(decrypt(vault.eUint8(), address(vault), keypair, permit), 255);
    assertEq(decrypt(vault.eAddress(), address(vault), keypair, permit), alice);
}
```

The duration is in seconds, and must be a whole number of days, from 1 to 365. `decrypt` reverts when the keypair is
not the one that the permit names. Run the test with
`forge test --match-path test/examples/decrypt/Decrypt.t.sol --match-test '^test_decryptWithAKeypairAndAPermit\('`.

## Decrypt as a delegate

An account can let another account read its values through one contract. The delegate signs the permit, and passes the
address of the delegator as the last argument of `signLegacyDecryptionPermit`.

<!-- source: test/examples/decrypt/Decrypt.t.sol#delegated -->

```solidity
function test_decryptAsADelegate() public {
    (address bob, uint256 bobKey) = makeAddrAndKey("bob");

    // alice lets bob read, through the vault, what she may read, for one day. Read the ACL first:
    // `fhevm.protocol()` is a call, and `vm.prank` applies to the next call.
    IACL acl = IACL(fhevm.protocol().acl);
    vm.prank(alice);
    acl.delegateForUserDecryption(bob, address(vault), uint64(block.timestamp + 1 days));

    TransportKeypair memory keypair = generateTransportKeypair();
    address[] memory contracts = new address[](1);
    contracts[0] = address(vault);

    // bob signs; the permit names alice, whose access bob reads through.
    SignedDecryptionPermit memory permit =
        signLegacyDecryptionPermit(bobKey, keypair, contracts, block.timestamp, 1 days, alice);

    assertEq(decrypt(vault.eUint32(), address(vault), keypair, permit), 70_000);
}
```

A delegate decrypts only after the owner delegates: Alice calls `delegateForUserDecryption` on the ACL for `vault`,
through the public `IACL` interface, which `@fhevm/forge/interfaces/IACL.sol` declares. Without the delegation,
`decrypt` reverts.
Run the test with
`forge test --match-path test/examples/decrypt/Decrypt.t.sol --match-test '^test_decryptAsADelegate\('`.

When the delegator is a contract, such as a smart wallet, the contract delegates with `FHE.delegateUserDecryption`:

<!-- source: test/examples/DelegatedUserDecryption.t.sol#walletDelegates -->

```solidity
function _delegate(address delegateAddress) private {
    vm.prank(bob);
    smartWallet.delegateUserDecryption(delegateAddress, address(counter), uint64(block.timestamp + 100 + 86400));
}

/// The delegate signs a permit naming the wallet as delegator, then reads through it.
function _readAsDelegate(euint32 value, uint256 delegateKey) private returns (uint32) {
    TransportKeypair memory keypair = generateTransportKeypair();
    address[] memory contracts = new address[](1);
    contracts[0] = address(counter);
    SignedDecryptionPermit memory permit =
        signLegacyDecryptionPermit(delegateKey, keypair, contracts, block.timestamp, 1 days, address(smartWallet));
    return decrypt(value, address(counter), keypair, permit);
}

/// hardhat: 'smartWallet owner delegates his own EOA to decrypt the smartWallet count'
function test_ownerDelegatesHisOwnEoa() public {
    _delegate(bob);
    assertEq(_readAsDelegate(counter.getCount(), bobKey), 7);
}
```

`smartWallet` is a `SmartWalletWithDelegation` that Bob owns. The wallet sent the increment to `counter`, so `counter`
allowed the wallet, not Bob, on the count. `smartWallet.delegateUserDecryption` calls `FHE.delegateUserDecryption`.
`bob` and `bobKey` come from `makeAddrAndKey("bob")`. Run the test with
`forge test --match-path test/examples/DelegatedUserDecryption.t.sol --match-test '^test_ownerDelegatesHisOwnEoa\('`.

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

Read cleartext `i` with the accessor of its type, such as `uint8At(i)` or `addressAt(i)`, or by handle with
`plaintext(handle)`. An accessor of another type reverts with `TypeMismatch`. Run the test with
`forge test --match-path test/examples/decrypt/Decrypt.t.sol --match-test '^test_decryptSeveralValuesAtOnce\('`.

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
permit. Run the test with
`forge test --match-path test/examples/decrypt/Decrypt.t.sol --match-test '^test_decryptTwoToFiveValues\('`.

## Learn more

- [Read values without permission](read-values-without-permission.md): check a result whatever the ACL says.
- [Handles, inputs and the ACL](../../concepts/handles-inputs-and-the-acl.md): who may read a value, and why.
- The [API reference](../../../reference/) lists every form of `decrypt`, `signLegacyDecryptionPermit`, and the
  accessors of `Plaintexts`.
- [Access control list](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl), in the protocol docs.
