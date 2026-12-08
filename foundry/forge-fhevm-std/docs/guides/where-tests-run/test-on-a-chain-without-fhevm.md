---
title: Test on a chain without FHEVM
description: Fork a chain that has no FHEVM protocol, as Arbitrum, with cleartextChain, and deploy a production contract under the fhevm-debug profile.
---

# Test on a chain without FHEVM

Arbitrum, Base, and many other chains carry no FHEVM protocol. `cleartextChain` forks such a chain, and the library
deploys the cleartext stack into the fork. The fork keeps the real chain id, so a production contract needs the
`fhevm-debug` build profile to find the stack.

## Fork the chain with `cleartextChain`

Declare the alias of the chain in `[rpc_endpoints]`, or set `<ALIAS>_RPC_URL`, as `ARBITRUM_RPC_URL`. Then fork the
chain with `cleartextChain`:

<!-- source: test/fork/CleartextOnForeignChain.t.sol#provision -->

```solidity
function test_theCleartextStackIsProvisionedOnFirstContact() public {
    vm.skip(!forked);
    FhevmChain memory arbitrum = cleartextChain("arbitrum");
    fhevm.createSelectFork(arbitrum);

    assertEq(block.chainid, 42161, "Arbitrum's chain id, untouched");
    assertGt(arbitrum.acl.code.length, 0, "the cleartext stack is deployed in the fork");
}
```

`cleartextChain("arbitrum")` describes the cleartext stack at its usual addresses, with the RPC URL of the `arbitrum`
alias. At the fork, the library finds no stack at those addresses, and deploys the stack into the fork. The fork keeps
the chain id of Arbitrum. `forked` is true when the run configures a URL for `arbitrum`. Set `ARBITRUM_RPC_URL` to the
URL of your Arbitrum endpoint, then run the test:

```sh
forge test --match-path test/fork/CleartextOnForeignChain.t.sol --match-test '^test_theCleartextStackIsProvisionedOnFirstContact\('
```

`getFhevmChain("arbitrum")` reverts: `getFhevmChain` returns only chains that a group of the FHEVM protocol serves.
Arbitrum has no built-in RPC URL either, so the run must give one.

The Arbitrum node is not anvil: the stack exists in the fork only, and each new fork deploys the stack again.

> [!WARNING]
> Select the fork in `setUp`, or as the first statement of the test, before any SDK call and before any call to a
> contract that uses FHE, and compute on the fork every value that the test checks on the fork. When a test uses FHEVM
> before its first fork, the stack of the fork holds what the in-memory stack held, a decryption makes the fork fail,
> and a later fork of the chain fails with `ENTRY NAMES A CONTRACT THAT IS NOT THERE`.
> [Use FHEVM after the first fork](../../concepts/local-and-forked-stacks.md#use-fhevm-after-the-first-fork) lists what to do and what to avoid.

## See why a production contract reverts

A production contract inherits `ZamaEthereumConfig` from `@fhevm/solidity`. The `ZamaConfig` library finds the
addresses of the protocol from `block.chainid`, and has no entry for Arbitrum, chain 42161. The constructor of the
contract reverts:

<!-- source: test/fork/CleartextOnForeignChain.t.sol#defaultRefuses -->

```solidity
function test_default_theProductionConfigRefusesTheChain() public {
    vm.skip(!forked || debugBuild);
    fhevm.createSelectFork(cleartextChain("arbitrum"));

    vm.expectRevert(ProfileConfig.ZamaProtocolUnsupported.selector);
    this.deployCounterExternally();
}
```

`ProfileConfig` is the `ZamaConfig` library of the current build profile. `deployCounterExternally` is a helper of the
test that deploys `FHECounterPublicDecrypt`, an example counter, in an external call. `debugBuild` is true under the
`fhevm-debug` profile. Run the test under the default profile:

```sh
forge test --match-path test/fork/CleartextOnForeignChain.t.sol --match-test '^test_default_theProductionConfigRefusesTheChain\('
```

## Add the `fhevm-debug` profile

The `fhevm-debug` profile compiles every contract against `DebugZamaConfig.sol` of `@fhevm/forge`, in place of the
`ZamaConfig.sol` of `@fhevm/solidity`. `DebugZamaConfig` finds the cleartext stack on any chain. The source of your
contracts does not change.

Add the profile to `foundry.toml`:

```toml
# NEVER deploy from this profile
[profile.fhevm-debug]
out = "out-fhevm-debug"
cache_path = "cache-fhevm-debug"
remappings = ["@fhevm/solidity/config/ZamaConfig.sol=node_modules/@fhevm/forge/src/config/DebugZamaConfig.sol"]
```

The remapping targets the npm install. With another install method, write the path of `src/config/DebugZamaConfig.sol`
in the installed `@fhevm/forge`. The `out` and `cache_path` folders of the profile keep the debug build apart from
the build that your deploy scripts use.

> [!IMPORTANT]
> Keep the name `fhevm-debug`. `DebugZamaConfig` reads `FOUNDRY_PROFILE`, and reverts when the value is not
> `fhevm-debug`.

## Run under the profile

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

## Know what the debug build refuses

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

- [Fork a public chain](fork-a-public-chain.md): fork a chain that carries the protocol, and the order in which the
  library finds an RPC URL.
- [Fork anvil or a cleartext node](fork-anvil-or-a-cleartext-node.md): the cleartext stack on a node.
- [Chains and RPC](../../reference/chains-and-rpc.md): the built-in chains, and the `fhevm-debug` profile.
- The [API reference](../../../reference/) of `@fhevm/forge`.
