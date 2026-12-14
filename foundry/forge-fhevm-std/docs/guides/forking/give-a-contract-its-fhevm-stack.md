---
title: Give a contract its FHEVM stack
description: Deploy a contract on a fork of a chain that your @fhevm/solidity's ZamaConfig does not list, with a test variant of the contract, a variant of ZamaConfig.sol, or the fhevm-debug profile.
---

# Give a contract its FHEVM stack

On a fork of a chain that your `@fhevm/solidity`'s `ZamaConfig` does not list, a production contract reverts with
`ZamaProtocolUnsupported()`. [Test on a chain without FHEVM](test-on-a-chain-without-fhevm.md) explains why. This page
gives the contract the fork's FHEVM stack addresses, so the test can deploy it.

## Choose a method

| Method | What changes | Chain without FHEVM | Chain whose stack `ZamaConfig` does not list |
| --- | --- | --- | --- |
| [Pass the stack to the constructor](#method-1-pass-the-stack-to-the-constructor) | the test deploys a test variant of the contract | yes | yes |
| [Remap to a variant of `ZamaConfig.sol`](#remap-to-a-variant-of-zamaconfigsol-that-lists-the-chain) | the build | yes | yes |
| [Remap to the debug config](#remap-to-the-debug-config-of-fhevmforge) | the build | yes | no |

The examples use the chain `foo`, with chain id `0xdeadbeef`.

## Method 1: pass the stack to the constructor

Deploy a test variant of the contract whose constructor receives the stack instead of reading `ZamaConfig`:

<!-- source: test/examples/chains/ZamaConfigUnknownChain.t.sol#imports -->

```solidity
import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";

contract AddOneOnForkedStack is AddOne {
    constructor(CoprocessorConfig memory forkConfig) {
        FHE.setCoprocessor(forkConfig);
    }
}
```

`CoprocessorConfig` has three fields: `ACLAddress`, `CoprocessorAddress`, and `KMSVerifierAddress`.
`ZamaEthereumConfig`'s constructor passes the same struct to `FHE.setCoprocessor`, filled from `ZamaConfig`.

Then deploy the test variant with the fork's stack:

<!-- source: test/examples/chains/ZamaConfigUnknownChain.t.sol#doForkedStack -->

```solidity
function test_DO_deployWithTheStackOfTheFork_computesAndDecrypts() public {
    assertEq(block.chainid, 0xdeadbeef); // a fork keeps the chain's id

    // ZamaConfig has no entry for foo.
    vm.expectRevert(ZamaConfig.ZamaProtocolUnsupported.selector);
    new AddOneEthereum();

    FhevmProtocolConfig memory forkStack = fhevm.protocol();
    AddOneOnForkedStack addOne = new AddOneOnForkedStack(
        CoprocessorConfig({
            ACLAddress: forkStack.acl,
            CoprocessorAddress: forkStack.executor,
            KMSVerifierAddress: forkStack.kmsVerifier
        })
    );

    (externalEuint64 input, bytes memory proof) = encryptUint64(41, address(addOne), ALICE);
    vm.prank(ALICE);
    addOne.addOne(input, proof);
    assertEq(decryptPublic(addOne.result()), 42);
}
```

`AddOneEthereum` inherits `ZamaEthereumConfig`. `ZamaMultiChainConfig`, the config of every chain that `ZamaConfig`
knows, reverts the same way. `fhevm.protocol()` returns the fork's stack: the cleartext stack on a chain without FHEVM,
or the addresses registered for the chain.

- **Do** keep the contract's logic in one place, such as the abstract contract `AddOne`, so the production contract and
  the test variant differ only in how they find the stack.
- **Avoid** `vm.chainId(31337)` before the deployment to satisfy `ZamaConfig`. The constructor then gets the local
  stack's addresses, not the stack of the chain that the fork runs.

> [!NOTE]
> The test variant fixes the test, not the production contract: on the chain, the production contract reverts until it
> compiles against a `ZamaConfig` that lists the chain.

## Method 2: remap `ZamaConfig.sol`

A build profile can remap `@fhevm/solidity/config/ZamaConfig.sol` to another file. Every contract of the build then
compiles against that file, your contracts' source does not change, and the test deploys the production contract with
a plain `new`.

### Remap to a variant of `ZamaConfig.sol` that lists the chain

Copy your installed `@fhevm/solidity`'s `ZamaConfig.sol`, and add a branch for the chain id in each function that
routes by `block.chainid`, such as `getEthereumCoprocessorConfig`:

<!-- source: test/examples/chains/contracts/zama-config-foo/ZamaConfig.sol#fooBranch -->

```solidity
function getEthereumCoprocessorConfig() internal view returns (CoprocessorConfig memory config) {
    if (block.chainid == 1) {
        config = _getEthereumConfig();
    } else if (block.chainid == 11155111) {
        config = _getSepoliaConfig();
    } else if (block.chainid == 31337) {
        config = _getLocalConfig();
    } else if (block.chainid == 0xdeadbeef) {
        config = _getFooConfig();
    } else {
        revert ZamaProtocolUnsupported();
    }
}
```

Then add the stack's addresses:

<!-- source: test/examples/chains/contracts/zama-config-foo/ZamaConfig.sol#fooConfig -->

```solidity
function _getFooConfig() private pure returns (CoprocessorConfig memory) {
    // foo stands in for a chain here: its stack is the in-memory stack, at the usual addresses.
    return CoprocessorConfig({
        ACLAddress: 0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D,
        CoprocessorAddress: 0xe3a9105a3a932253A70F126eb1E3b589C643dD24,
        KMSVerifierAddress: 0x901F8942346f7AB3a01F6D7613119Bca447Bb030
    });
}
```

On a chain whose stack `ZamaConfig` does not list, use the addresses from the contract addresses page. On a chain
without FHEVM, use the cleartext stack's addresses.

Remap the file in a `foundry.toml` profile with its own `out` and `cache_path`:

```toml
[profile.zama-config-foo]
out = "out-zama-config-foo"
cache_path = "cache-zama-config-foo"
remappings = ["@fhevm/solidity/config/ZamaConfig.sol=test/zama-config-foo/ZamaConfig.sol"]
```

Under `FOUNDRY_PROFILE=zama-config-foo`, the production contract deploys on `foo`:

<!-- source: test/examples/chains/ZamaConfigVariant.t.sol#doVariant -->

```solidity
function test_DO_aZamaConfigThatListsFoo_deploysTheProductionContract() public {
    assertEq(block.chainid, 0xdeadbeef);

    AddOneEthereumWithFoo addOne = new AddOneEthereumWithFoo();

    (externalEuint64 input, bytes memory proof) = encryptUint64(41, address(addOne), ALICE);
    vm.prank(ALICE);
    addOne.addOne(input, proof);
    assertEq(decryptPublic(addOne.result()), 42);
}
```

`AddOneEthereumWithFoo` is `AddOneEthereum` compiled against the variant. This example imports the variant directly;
your project uses the remapping.

### Remap to the debug config of `@fhevm/forge`

For a chain without FHEVM, `@fhevm/forge` ships `DebugZamaConfig.sol`, which finds the cleartext stack on any chain.
The `fhevm-debug` profile compiles every contract against it instead of `@fhevm/solidity`'s `ZamaConfig.sol`. It gives
only the cleartext addresses, so on a chain whose stack your `ZamaConfig` does not list, remap to a variant instead.

Add the profile to `foundry.toml`:

```toml
# NEVER deploy from this profile
[profile.fhevm-debug]
out = "out-fhevm-debug"
cache_path = "cache-fhevm-debug"
remappings = ["@fhevm/solidity/config/ZamaConfig.sol=node_modules/@fhevm/forge/src/config/DebugZamaConfig.sol"]
```

The remapping targets the npm install. With another [install method](../../installation.md), the file is at:

- forge install: `lib/fhevm-forge/src/config/DebugZamaConfig.sol`
- Soldeer: `dependencies/@fhevm-forge-<version>/src/config/DebugZamaConfig.sol`, where `<version>` is the installed
  version of `@fhevm-forge`

The profile's own `out` and `cache_path` keep the debug build apart from the build that your deploy scripts use.

> [!NOTE]
> Keep the name `fhevm-debug`: `DebugZamaConfig` reads `FOUNDRY_PROFILE` and reverts on any other value.

### Run under the `fhevm-debug` profile

Set `FOUNDRY_PROFILE=fhevm-debug`. The production counter now deploys with a plain `new`:

<!-- source: test/fork/CleartextOnForeignChain.t.sol#debugFlow -->

```solidity
function test_debug_encryptComputeAndDecryptUnderTheRealChainId() public {
    vm.skip(!forked || !debugBuild);
    fhevm.createSelectFork(cleartextChain("arbitrum"));
    FHECounterPublicDecrypt counter = new FHECounterPublicDecrypt();

    (externalEuint32 v, bytes memory proof) = encryptUint32(5, address(counter), alice);
    vm.prank(alice);
    counter.increment(v, proof);

    assertEq(decryptPublic(counter.getCount()), 5, "encrypt, compute, public decrypt");
    assertEq(uint64(uint256(euint32.unwrap(counter.getCount())) >> 16), 42161, "handle chain-id bytes");
}
```

The handle holds chain id 42161, because the fork keeps the real chain id. On a chain where the protocol exists, such
as Ethereum mainnet, `DebugZamaConfig` gives the same addresses as `ZamaConfig`.

### Know what the debug build refuses

The debug build cannot reach a real deployment by mistake:

- Under Forge with another profile, a debug-built contract's constructor reverts with `DebugConfigOutsideDebugProfile`.
- Outside Forge, the constructor reverts with `DebugConfigOnProductionChain`.
- Every debug-built contract's bytecode holds the string `forge-fhevm-std DEBUG config: never deploy`. A CI step can
  search the artifacts for it.

The first case, as a test under the default profile:

<!-- source: test/fork/CleartextOnForeignChain.t.sol#debugOutsideProfile -->

```solidity
function test_default_aDebugBuiltDappRefusesAnyOtherProfile() public {
    vm.skip(debugBuild);
    vm.expectRevert(
        abi.encodeWithSelector(
            DebugConfig.DebugConfigOutsideDebugProfile.selector,
            vm.envOr("FOUNDRY_PROFILE", string("")),
            DebugConfig.FHEVM_DEBUG_CONFIG
        )
    );
    this.deployAlwaysDebugExternally();
}
```

The library also refuses to put the cleartext stack on a chain that carries the protocol. Ethereum mainnet and Sepolia
always get the deployed protocol, so a fork of `cleartextChain("mainnet")` reverts. This test needs `MAINNET_RPC_URL`:

<!-- source: test/fork/CleartextOnForeignChain.t.sol#mainnetRefused -->

```solidity
function test_namingMainnetAsACleartextChainIsRefused() public {
    vm.skip(!mainnetToo);
    FhevmChain memory pretender = cleartextChain("mainnet");
    assertEq(pretender.fhevmGroup, "local", "what the helper claims");

    vm.expectRevert(bytes(LibFhevmFail.liveStackExists(1, "mainnet", "mainnet")));
    this.forkExternally(pretender);
}
```

## Learn more

- [Test on a chain without FHEVM](test-on-a-chain-without-fhevm.md)
- [Fork a chain that the table does not list](fork-a-public-chain.md#fork-a-chain-that-the-table-does-not-list)
- [Chains and RPC](../../reference/chains-and-rpc.md)
- [API reference](../../../reference/)
