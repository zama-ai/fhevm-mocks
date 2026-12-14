---
title: Give a contract its FHEVM stack
description: Deploy a contract on a fork of a chain that the ZamaConfig of your @fhevm/solidity does not list, with a test variant of the contract, a variant of ZamaConfig.sol, or the fhevm-debug profile.
---

# Give a contract its FHEVM stack

On a fork of a chain that the `ZamaConfig` of your `@fhevm/solidity` does not list, a production contract reverts with
`ZamaProtocolUnsupported()`: [Test on a chain without FHEVM](test-on-a-chain-without-fhevm.md) shows how to fork such a
chain, and why the contract reverts. This page gives the contract the addresses of the FHEVM stack of the fork, so that
the test can deploy it.

## Choose a method

Two methods give the contract the addresses of the stack:

| Method | What changes | Chain without FHEVM | Chain whose stack `ZamaConfig` does not list |
| --- | --- | --- | --- |
| [Pass the stack to the constructor](#method-1-pass-the-stack-to-the-constructor) | the test deploys a test variant of the contract | yes | yes |
| [Remap to a variant of `ZamaConfig.sol`](#remap-to-a-variant-of-zamaconfigsol-that-lists-the-chain) | the build | yes | yes |
| [Remap to the debug config](#remap-to-the-debug-config-of-fhevmforge) | the build | yes | no |

The examples of the methods use the chain `foo`, with chain id `0xdeadbeef`.

## Method 1: pass the stack to the constructor

Deploy a test variant of the contract, whose constructor receives the stack instead of reading `ZamaConfig`:

<!-- source: test/examples/chains/ZamaConfigUnknownChain.t.sol#testVariant -->

```solidity
/// The test variant of the contract: the constructor receives the FHEVM stack instead of reading `ZamaConfig`.
contract AddOneOnForkedStack is AddOne {
    constructor(CoprocessorConfig memory forkConfig) {
        FHE.setCoprocessor(forkConfig);
    }
}
```

`CoprocessorConfig` is a struct of `@fhevm/solidity`, defined in `@fhevm/solidity/lib/Impl.sol`, with three fields:
`ACLAddress`, `CoprocessorAddress`, and `KMSVerifierAddress`. `FHE.setCoprocessor` takes it, as the constructor of
`ZamaEthereumConfig` does with the addresses that `ZamaConfig` returns. The test variant imports both:

<!-- source: test/examples/chains/ZamaConfigUnknownChain.t.sol#imports -->

```solidity
import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
```

Then deploy the test variant with the stack of the fork:

<!-- source: test/examples/chains/ZamaConfigUnknownChain.t.sol#doForkedStack -->

```solidity
/// DO: on the fork of foo, deploy the test variant with the FHEVM stack of the fork.
function test_DO_deployWithTheStackOfTheFork_computesAndDecrypts() public {
    // 1. The test forked foo: the fork keeps the chain id of foo.
    assertEq(block.chainid, 0xdeadbeef);

    // 2. ZamaConfig has no entry for foo: the production contract reverts.
    vm.expectRevert(ZamaConfig.ZamaProtocolUnsupported.selector);
    new AddOneEthereum();

    // 3. The contract cannot find the stack of the fork, so the test passes it to the test variant.
    FhevmProtocolConfig memory forkStack = fhevm.protocol();
    AddOneOnForkedStack addOne = new AddOneOnForkedStack(
        CoprocessorConfig({
            ACLAddress: forkStack.acl,
            CoprocessorAddress: forkStack.executor,
            KMSVerifierAddress: forkStack.kmsVerifier
        })
    );

    // 4. The contract computes on foo.
    (externalEuint64 input, bytes memory proof) = encryptUint64(41, address(addOne), ALICE);
    vm.prank(ALICE);
    addOne.addOne(input, proof);
    assertEq(decryptPublic(addOne.result()), 42);
}
```

Step by step:

1. The test forked `foo`. A fork keeps the chain id of the chain, so `block.chainid` is `0xdeadbeef`.
2. `ZamaConfig` has no entry for `0xdeadbeef`, so the constructor of `AddOneEthereum`, which inherits
   `ZamaEthereumConfig`, reverts with `ZamaProtocolUnsupported()`. `ZamaMultiChainConfig`, the config of every chain
   that `ZamaConfig` knows, reverts the same way.
3. `fhevm.protocol()` returns the stack of the fork, here `forkStack`: the cleartext stack on a chain without FHEVM,
   or the addresses registered for the chain. `FHE.setCoprocessor` takes three of them: the ACL, the executor, and the
   KMS verifier.
4. The test variant adds one to 41 on the stack of the fork, and the public decryption gives 42.

- **Do** keep the logic of the contract in one place, as the abstract contract `AddOne`, so that the production
  contract and the test variant differ only in how they find the stack.
- **Avoid** `vm.chainId(31337)` before the deployment, to satisfy `ZamaConfig`. The constructor then gets the
  addresses of the local stack, not the stack of the chain that the fork runs.

The test variant makes the test work, not the production contract: deployed on the chain, the production contract
reverts in the same way until it compiles against a `ZamaConfig` that knows the chain.

## Method 2: remap `ZamaConfig.sol`

A build profile can remap `@fhevm/solidity/config/ZamaConfig.sol` to another file. Every contract of the build then
compiles against that file, and the source of your contracts does not change: the test deploys the production contract
with a plain `new`.

### Remap to a variant of `ZamaConfig.sol` that lists the chain

Copy the `ZamaConfig.sol` of your installed `@fhevm/solidity`, and add the chain: a branch for its chain id in each
function that routes by `block.chainid`, as `getEthereumCoprocessorConfig`,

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
        config = _getFooConfig(); // added: the chain foo
    } else {
        revert ZamaProtocolUnsupported();
    }
}
```

and the addresses of its stack:

<!-- source: test/examples/chains/contracts/zama-config-foo/ZamaConfig.sol#fooConfig -->

```solidity
/// @dev chainid == 0xdeadbeef: the addresses of the stack of foo.
function _getFooConfig() private pure returns (CoprocessorConfig memory) {
    // In this test, foo stands in for a chain: its stack is the in-memory stack, at the usual addresses.
    return CoprocessorConfig({
        ACLAddress: 0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D,
        CoprocessorAddress: 0xe3a9105a3a932253A70F126eb1E3b589C643dD24,
        KMSVerifierAddress: 0x901F8942346f7AB3a01F6D7613119Bca447Bb030
    });
}
```

On a chain whose stack `ZamaConfig` does not list, write the addresses from the contract addresses page. On a chain
without FHEVM, write the addresses of the cleartext stack. In this example, `foo` stands in for a chain, and its stack
is the in-memory stack.

Then remap the file in a profile of `foundry.toml`, with its own `out` and `cache_path`:

```toml
[profile.zama-config-foo]
out = "out-zama-config-foo"
cache_path = "cache-zama-config-foo"
remappings = ["@fhevm/solidity/config/ZamaConfig.sol=test/zama-config-foo/ZamaConfig.sol"]
```

Under `FOUNDRY_PROFILE=zama-config-foo`, the production contract deploys on `foo`:

<!-- source: test/examples/chains/ZamaConfigVariant.t.sol#doVariant -->

```solidity
/// DO: compiled against a `ZamaConfig` that lists foo, the production contract deploys on foo.
function test_DO_aZamaConfigThatListsFoo_deploysTheProductionContract() public {
    assertEq(block.chainid, 0xdeadbeef); // the fork of foo

    AddOneEthereumWithFoo addOne = new AddOneEthereumWithFoo();

    (externalEuint64 input, bytes memory proof) = encryptUint64(41, address(addOne), ALICE);
    vm.prank(ALICE);
    addOne.addOne(input, proof);
    assertEq(decryptPublic(addOne.result()), 42);
}
```

`AddOneEthereumWithFoo` is `AddOneEthereum` compiled against the variant: the test of this example imports the variant
directly, where your project uses the remapping.

### Remap to the debug config of `@fhevm/forge`

On a chain without FHEVM, `@fhevm/forge` ships the file to remap to: `DebugZamaConfig.sol`, which finds the cleartext
stack on any chain. The `fhevm-debug` profile compiles every contract against it, in place of the `ZamaConfig.sol` of
`@fhevm/solidity`. `DebugZamaConfig` gives the cleartext addresses, so this file does not fit a chain whose stack your
`ZamaConfig` does not list: remap to a variant there.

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

The `out` and `cache_path` folders of the profile keep the debug build apart from
the build that your deploy scripts use.

> [!IMPORTANT]
> Keep the name `fhevm-debug`. `DebugZamaConfig` reads `FOUNDRY_PROFILE`, and reverts when the value is not
> `fhevm-debug`.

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

On the fork of Arbitrum, the test encrypts, calls, and decrypts as on the local stack. A handle holds the chain id
42161, because the fork keeps the real chain id. Run the test:

```sh
FOUNDRY_PROFILE=fhevm-debug forge test --match-path test/fork/CleartextOnForeignChain.t.sol --match-test '^test_debug_encryptComputeAndDecryptUnderTheRealChainId\('
```

On a chain where the protocol exists, as Ethereum mainnet, `DebugZamaConfig` gives the same addresses as `ZamaConfig`.

### Know what the debug build refuses

The debug build cannot reach a real deployment by mistake:

- Under Forge with another profile, the constructor of a debug-built contract reverts with
  `DebugConfigOutsideDebugProfile`.
- Outside Forge, the constructor reverts with `DebugConfigOnProductionChain`.
- The bytecode of every debug-built contract holds the string `forge-fhevm-std DEBUG config: never deploy`. A CI step
  can search for this string in the artifacts.

The first case, as a test:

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

A contract built with the debug configuration refuses to deploy outside the `fhevm-debug` profile, with
`DebugConfigOutsideDebugProfile`. Run the test under the default profile:

```sh
forge test --match-path test/fork/CleartextOnForeignChain.t.sol --match-test '^test_default_aDebugBuiltDappRefusesAnyOtherProfile\('
```

The library also refuses to put the cleartext stack on a chain that carries the protocol:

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

Ethereum mainnet and Sepolia always get the deployed protocol: a fork of `cleartextChain("mainnet")` reverts, because a
live stack exists on mainnet. Run the test with `MAINNET_RPC_URL` set:

```sh
forge test --match-path test/fork/CleartextOnForeignChain.t.sol --match-test '^test_namingMainnetAsACleartextChainIsRefused\('
```

## Learn more

- [Test on a chain without FHEVM](test-on-a-chain-without-fhevm.md): fork a chain without FHEVM, or a chain whose stack
  `ZamaConfig` does not list.
- [Fork a public chain](fork-a-public-chain.md): register a chain that the table does not list.
- [Chains and RPC](../../reference/chains-and-rpc.md): the built-in chains, and `setFhevmChain`.
- The [API reference](../../../reference/) of `@fhevm/forge`.
