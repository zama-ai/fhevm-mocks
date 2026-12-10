---
title: Fork a public chain
description: Fork Sepolia or Ethereum mainnet in a test, choose the FHEVM group, the RPC URL and the block, or let forge test --fork-url fork for you.
---

# Fork a public chain

A fork test runs your contracts against the FHEVM protocol that Sepolia or Ethereum mainnet deploys. The library uses
the deployed protocol as it is, and records the cleartext of each FHE operation that runs on the fork. The test then
encrypts, calls, and decrypts as it does in memory.

## Fork in `setUp`

Call `fhevm.createSelectFork` with the chain that `getFhevmChain` returns:

<!-- source: test/fork/SepoliaFHETestAdd.t.sol#forkSepolia -->

```solidity
// One line: fork Sepolia at `forkBlock`, and name the FHEVM stack of the fork. The library prepares
// the stack at the first call to the library; nothing else to set up.
fhevm.createSelectFork(getFhevmChain("sepolia"), forkBlock);
```

`getFhevmChain("sepolia")` returns the Sepolia stack of the `testnet` group, the default group of `sepolia`: the chain
id, the RPC URL, and the addresses of the FHEVM contracts. [Choose the chain and the group](#choose-the-chain-and-the-group)
explains groups. `fhevm.createSelectFork` forks Sepolia at `forkBlock` and points the library at that stack. The block
number is optional, and advised: [Pin the block](#pin-the-block) says why, and how to choose it.

`fhevm` is a member of the test contract, as `vm` is: a test that inherits `TestFhevm` needs no import.

> [!WARNING]
> Fork with `fhevm.createSelectFork`, never with `vm.createSelectFork`. After a fork through `vm`, the next call to the
> library reverts with a `FORK DRIFT` message: the library does not know which stack the fork is on.

After the fork, the test runs on Sepolia:

<!-- source: test/fork/SepoliaFHETestAdd.t.sol#addAndDecrypt -->

```solidity
function test_addToAnExistingValueAndDecrypt() public {
    vm.skip(!forked);

    // 1. The value `FHETest` already holds. Minted before the fork, so nothing can know it...
    euint32 current = FHE_TEST.getEuint32Of(SENDER);
    // 2. ...and the test states what it is worth.
    forkUnknown(current, 1000);

    // 3. Encrypt a new value, as SENDER would through the SDK.
    (externalEuint32 input, bytes memory proof) = encryptUint32(337, address(FHE_TEST), SENDER);

    // 4. Add on Sepolia, publicly decryptable.
    vm.prank(SENDER);
    FHE_TEST.addEuint32(input, proof, 337, true);

    // 5. Decrypt the sum.
    assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1337);
}
```

`FHE_TEST` is the `FHETest` contract that is deployed on Sepolia, and `SENDER` is an account that stored a value in
`FHE_TEST` before the fork. `forked` is true when `setUp` forked. The handle that `getEuint32Of` returns existed before
the fork, so the library does not know its cleartext: `forkUnknown` states that the handle holds 1000. Set
`SEPOLIA_RPC_URL` to the URL of your Sepolia endpoint, then run the test:

```sh
forge test --match-path test/fork/SepoliaFHETestAdd.t.sol --match-test '^test_addToAnExistingValueAndDecrypt\('
```

## Choose the chain and the group

A group is one FHEVM network: the built-in table holds `mainnet` and `testnet`. One chain can carry the stacks of
several groups when the test registers another stack with `setFhevmChain`. With one argument, `getFhevmChain` uses the
default group of the alias.

| Call | Chain | Group |
| --- | --- | --- |
| `getFhevmChain("mainnet")` | Ethereum mainnet | `mainnet` |
| `getFhevmChain("sepolia")` | Sepolia | `testnet`, the default group of `sepolia` |
| `getFhevmChain("testnet", "sepolia")` | Sepolia | `testnet` |

To change the default group of an alias, call `setDefaultFhevmGroup(alias, group)`.
[Chains and RPC](../../reference/chains-and-rpc.md) lists every alias and group.

## Fork a chain that the table does not list

Zama deploys FHEVM on new chains between versions of `@fhevm/forge`, so the table of the installed version can miss a
chain that runs FHEVM. To fork that chain, register its stack with `setFhevmChain`, with the addresses of the
[contract addresses](https://docs.zama.org/protocol/solidity-guides/smart-contract/configure/contract_addresses) page
of the protocol.

The example below uses BNB Smart Chain mainnet, chain 56. The table of this version lists the chain: suppose that the
table does not, as in an earlier version. The code then registers the stack:

<!-- source: test/fork/UnlistedChainBnbMainnet.t.sol#registerMissingChain -->

```solidity
/// Registers the BNB Smart Chain mainnet stack when the installed table does not list it.
function _registerBnbMainnet() internal {
    // The addresses of the contract addresses page of the protocol.
    FhevmChainData memory bnbMainnet = FhevmChainData({
        fhevmGroup: "mainnet",
        chainId: 56,
        rpcUrl: "", // empty: the RPC URL of the alias `bnb_smart_chain`, as for a built-in chain
        relayerUrl: "https://relayer.mainnet.zama.org",
        acl: 0xf54F39596A0CADd7b6f3611053e710CC334f5bc9,
        fhevmExecutor: 0x2bD8708Aab9DE5D65f52E351893878e4D6a0db25,
        inputVerifier: 0x0F2F81FCE830d920B83fF67BA0b3CB2F1eD05104,
        kmsVerifier: 0x38956e8Cf7Fd93C1EC70740b14Ba81CB75cFa06F,
        protocolConfig: 0xe66Ce856Eb5206237b3F5e6bC33B76aeEE05D839,
        kmsGeneration: address(0), // BNB is not the canonical chain of `mainnet`
        decryption: 0x0f6024a97684f7d90ddb0fAAD79cB15F2C888D24,
        inputVerification: 0xcB1bB072f38bdAF0F328CdEf1Fc6eDa1DF029287
    });
    if (!_hasStack(getFhevmChains(56), "mainnet")) setFhevmChain("bnb_smart_chain", bnbMainnet);
}

/// Whether `stacks` holds a stack of `group`.
function _hasStack(FhevmChain[] memory stacks, string memory group) internal pure returns (bool) {
    for (uint256 i = 0; i < stacks.length; i++) {
        if (keccak256(bytes(stacks[i].fhevmGroup)) == keccak256(bytes(group))) return true;
    }
    return false;
}
```

Call `_registerBnbMainnet()` in `setUp`, then fork as for a built-in chain:
`fhevm.createSelectFork(getFhevmChain("mainnet", "bnb_smart_chain"))`. A registered stack forks as a built-in one.
`_hasStack` is code of the test, not of the library: the registration runs only when the table has no `mainnet` stack
for chain 56. Once a version lists the chain, the test uses the built-in stack, with no change.

- **Do** register the chain under its forge-std alias, as `bnb_smart_chain` for chain 56, and only when the table has
  no stack of the group for the chain id.
- **Do** leave `kmsGeneration` at the zero address, unless the chain is the canonical chain of its group: Ethereum for
  `mainnet`, Sepolia for `testnet`. `setFhevmChain` reverts on any other chain that sets `kmsGeneration`.
- **Avoid** a registration under another alias with no guard. In a group, a chain id has one alias. When a later
  version lists the chain, the registration reverts:

<!-- source: test/fork/UnlistedChainBnbMainnet.t.sol#avoidOtherAlias -->

```solidity
/// AVOID: an unguarded registration under another alias. Once the table lists chain 56, the call reverts.
function test_AVOID_registerAListedChainUnderAnotherAlias_reverts() public {
    FhevmChain memory bnbMainnet = getFhevmChain("mainnet", "bnb_smart_chain");

    vm.expectRevert(
        bytes(
            'StdFhevmChains setFhevmChain(string,FhevmChainData): Chain ID 56 already used by "bnb_smart_chain" in FHEVM group "mainnet".'
        )
    );
    this.setFhevmChainExternally("bsc", bnbMainnet); // AVOID: "bsc" is not the forge-std alias of chain 56
}
```

The table lists chain 56 under `bnb_smart_chain` in the `mainnet` group, so `setFhevmChain` refuses a second alias for
the same chain id. Under the forge-std alias and with no guard, the registration does not revert: it replaces the
built-in stack with the addresses that the test copied, which can be out of date.

When the `ZamaConfig` of your `@fhevm/solidity` does not list the chain either, a production contract cannot deploy on
the fork. [Test on a chain without FHEVM](test-on-a-chain-without-fhevm.md) shows why, and
[Give a contract its FHEVM stack](give-a-contract-its-fhevm-stack.md) shows how to deploy the contract anyway.

### Name the chains that run no FHEVM

A chain that the table does not list can still run FHEVM, and a later version of `@fhevm/forge` can list it. Suppose
that a helper of your tests picks the cleartext stack whenever the table has no stack for the chain id:

<!-- source: test/examples/chains/NoFhevmChains.t.sol#avoidHelper -->

```solidity
/// AVOID: when a later version lists the chain, the test changes stack without any error.
function _chainOfAvoid(uint256 chainId, string memory chainAlias) internal returns (FhevmChain memory) {
    FhevmChain[] memory stacks = getFhevmChains(chainId);
    return stacks.length == 0 ? cleartextChain(chainAlias) : stacks[0];
}
```

On a chain `foo`, with chain id `0xdeadbeef`, the helper switches stack when the table starts to list `foo`:

<!-- source: test/examples/chains/NoFhevmChains.t.sol#avoidSwitch -->

```solidity
/// AVOID: the same helper picks the cleartext stack, then the stack of foo once the table lists foo.
function test_AVOID_missingFromTheTableReadAsNoFhevm_switchesStackSilently() public {
    FhevmChain memory before = _chainOfAvoid(FOO_CHAIN_ID, "foo");
    assertEq(before.fhevmGroup, "local"); // the cleartext stack

    _registerFoo(); // plays the part of the upgrade that lists foo

    FhevmChain memory afterUpgrade = _chainOfAvoid(FOO_CHAIN_ID, "foo");
    assertEq(afterUpgrade.fhevmGroup, "mainnet"); // the stack of foo: no error, another stack
    assertNotEq(afterUpgrade.acl, before.acl);
}
```

Before the upgrade, the helper returns the cleartext stack of `cleartextChain`. After it, the helper returns the stack
of `foo`, at other addresses. Nothing reverts, so the test runs another stack without any error. In the test,
`_registerFoo` registers the stack of `foo` with `setFhevmChain`, as the upgrade would list it.

Instead, name the chains that run no FHEVM, and send any other chain to `getFhevmChain`:

<!-- source: test/examples/chains/NoFhevmChains.t.sol#doHelper -->

```solidity
/// DO: the chains that run no FHEVM, named one by one. Any other chain goes through `getFhevmChain`.
function _chainOf(string memory chainAlias) internal returns (FhevmChain memory) {
    bytes32 a = keccak256(bytes(chainAlias));
    if (a == keccak256("arbitrum") || a == keccak256("base")) return cleartextChain(chainAlias);
    return getFhevmChain(chainAlias); // reverts on an FHEVM chain that the table does not list
}
```

On `foo`, which the helper does not name and the table does not list, the helper reverts:

<!-- source: test/examples/chains/NoFhevmChains.t.sol#doReverts -->

```solidity
/// DO: on a chain that the helper does not name and that the table does not list, the helper reverts.
function test_DO_namedNoFhevmChains_revertOnAChainMissingFromTheTable() public {
    vm.expectRevert(
        bytes('StdFhevmChains getFhevmChain(string): Chain with alias "foo" not found in any FHEVM group.')
    );
    this.chainOfExternally("foo");
}
```

The test fails loudly, and the fix is to register the stack of `foo`, as above. Once the stack is registered, or a
later version lists `foo`, the helper returns that stack.

- **Do** name the chains that run no FHEVM, one by one, and call `cleartextChain` only for them.
- **Avoid** reading a chain missing from the table as a chain without FHEVM: a later version can list the chain.

## Set the RPC URL

The alias, as `sepolia`, also names the RPC URL. `getFhevmChain` takes the first URL that it finds, in this order:

1. The `rpcUrl` of a chain that you registered with `setFhevmChain`, when that field is not empty.
2. The alias in the `[rpc_endpoints]` section of `foundry.toml`.
3. The environment variable `<ALIAS>_RPC_URL`, with the alias in upper case: `SEPOLIA_RPC_URL`, `MAINNET_RPC_URL`.
4. A built-in public endpoint, for the chains that have one.

If no step gives a URL, `getFhevmChain` reverts with an error that names the alias and the variable.

To read the URLs from the environment, declare the aliases with variables:

```toml
[rpc_endpoints]
sepolia = "${SEPOLIA_RPC_URL}"
mainnet = "${MAINNET_RPC_URL}"
```

> [!IMPORTANT]
> An alias in `[rpc_endpoints]` wins over the environment variable. If `foundry.toml` declares
> `sepolia = "https://..."`, a value in `SEPOLIA_RPC_URL` changes nothing. If a declared alias names a variable that is
> not set, `getFhevmChain` reverts: the library never replaces a declared alias with the built-in endpoint.

The built-in endpoints are shared public endpoints, and they rate-limit a suite of fork tests quickly. Use an endpoint
of your own for a real suite.

To skip a fork test when the run gives no URL of its own, check the variable in `setUp`, as
`bytes(vm.envOr("SEPOLIA_RPC_URL", string(""))).length == 0`, and return before the fork. Then call `vm.skip` in the
test, as the test above does with `forked`. [Run in CI](../run-in-ci.md) shows a complete test.

## Pin the block

Give the block number as the second argument of `fhevm.createSelectFork`. Forge caches the state of a pinned block on
disk, so the next runs read the state from the cache and not from the endpoint. Without a block number, Forge forks
the latest block, and caches nothing that a later run can use.

> [!NOTE]
> A public endpoint often serves only the state of recent blocks. To pin an old block, use an endpoint that serves
> archive state.

## Let `forge test --fork-url` fork

With `--fork-url`, Forge starts every test on a fork, before any constructor runs. The library deploys nothing on
that fork. It finds the stack at the first call that names a contract:

<!-- source: test/forkurl/ForkUrl.t.sol#forkUrlFlow -->

```solidity
function test_theDappResolvesTheStackAndTheFlowWorks() public onlyForkUrl {
    FhevmChain memory sepolia = getFhevmChain("testnet", "sepolia");
    euint32 unknownEuint32 = FHE_TEST.getEuint32Of(SENDER);

    // Encrypt 337 to compute FHETest.current(euint32) + 337
    (externalEuint32 input, bytes memory proof) = encryptUint32(337, address(FHE_TEST), SENDER);
    assertEq(LibFhevmProtocol.currentConfig().acl, sepolia.acl, "resolved from the dApp");

    // We cannot know the value if `unknownEuint32`
    // So we say "Ok, if you encounter this encrypted data, make as if it was 1000"
    uint32 knownEuint32 = 1000;
    forkUnknown(unknownEuint32, knownEuint32);

    // FHE.add(unknownEuint32 = 1000, 337)
    // `true` make it publicly decryptable
    vm.prank(SENDER);
    FHE_TEST.addEuint32(input, proof, 337, true);

    assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), knownEuint32 + 337);
}
```

`encryptUint32(337, address(FHE_TEST), SENDER)` is the first call to the library. The library reads the coprocessor
configuration of `FHE_TEST`, and finds the Sepolia stack of the `testnet` group. `onlyForkUrl` is a modifier of the
test that skips the test unless the test runs on a fork of Sepolia. `LibFhevmProtocol.currentConfig()` returns the
stack that the library points at. Run the test:

```sh
forge test --fork-url "$SEPOLIA_RPC_URL" --match-path test/forkurl/ForkUrl.t.sol --match-test '^test_theDappResolvesTheStackAndTheFlowWorks\('
```

To pin the block, add `--fork-block-number`:

```sh
forge test --fork-url "$SEPOLIA_RPC_URL" --fork-block-number "$SEPOLIA_FORK_BLOCK" --match-path 'test/forkurl/*'
```

- Use `--fork-block-number`, not `--block-number`. `--block-number` forks the latest block and changes only the value
  of `block.number`. Forge then caches nothing that a later run can use.
- Sepolia carries two groups. If the first call to the library names no contract, the call reverts: the library
  cannot choose the group. Make the first call name a contract, as `encryptUint32(5, address(counter), alice)`, or
  fork with `fhevm.createSelectFork(getFhevmChain("testnet", "sepolia"))` instead of `--fork-url`.
- `--fork-url` applies to every test of the run. Use `--match-path` or `--no-match-path` to keep the in-memory tests
  out of the run.

## The HCU allowlist is off

A chain's `HCULimit` contract can keep an allowlist of the contracts that may compute. When the allowlist is on, an
FHE operation from a contract that is not on the list reverts with `CallerNotAllowlisted`. Zama administers the
allowlist on each chain: the ACL owner switches it on or off and admits contracts.

In `@fhevm/forge`, the allowlist is always off:

- In memory, the stack that the library deploys starts with the allowlist off.
- On a fork, `fhevm.createSelectFork` switches the allowlist off on the fork before your test runs.

`@fhevm/forge` is a development tool. You can build and test a dApp before Zama admits it, and the tests compute
whatever the allowlist on the chain says. The switch happens on the local fork only. Forge sends nothing to the
chain, so the real allowlist on Ethereum mainnet or any other chain does not change.

On the real chain, the allowlist still applies. If Zama has switched it on and your contract is not on the list,
every FHE operation of your contract reverts with `CallerNotAllowlisted`, even though the same code passes its tests
on a fork.

- Do: before you deploy, check with Zama whether the allowlist is on for the target chain, and ask Zama to admit
  your contract if it is.
- Avoid: reading a passing fork test as proof that your contract can compute on the real chain.

## Fork a chain on a newer protocol

A public chain can upgrade its protocol before you upgrade `@fhevm/forge`. The stack on the chain is then newer than
the library. `fhevm.createSelectFork` accepts such a stack only after a self-check on the fork: the check encrypts an
input, adds two values, and decrypts the result both ways. The fork then logs one `FUTURE PROTOCOL` warning. Forge
prints the logs of a test from verbosity `-vv` up, so run `forge test -vv` to see the warning. If the self-check fails,
`fhevm.createSelectFork` reverts with a `FUTURE PROTOCOL REFUSED` message that names the failing step:
[Troubleshooting](../../troubleshooting.md#a-fork-test-fails-with-future-protocol-refused) explains it. In both
cases, upgrade `@fhevm/forge`.

### Set the seed after the fork

The self-check encrypts and decrypts through the library, and both draw from Forge's random generator
(`vm.randomUint`). Forge does not rewind the generator. On a newer protocol, a seed set before the fork therefore gives
other values after the fork.

- Do: call `vm.setSeed` after `fhevm.createSelectFork`. From then on, the seed gives the same values on any stack.

<!-- source: test/fork/FutureClassification.t.sol#seedAfterFork -->

```solidity
fhevm.createSelectFork(chain, blockNumber);
vm.setSeed(SEED); // DO: the fork is prepared, nothing draws from the generator any more
```

- Avoid: calling `vm.setSeed` before the fork and expecting its values after the fork.

<!-- source: test/fork/FutureClassification.t.sol#avoidSeedBeforeFork -->

```solidity
vm.setSeed(SEED); // AVOID: the fork below draws from the generator
fhevm.createSelectFork(chain, blockNumber);
uint256 value = vm.randomUint(); // not the seed's first value
```

A fork of a chain whose protocol the library supports draws nothing from the generator. A later version of
`@fhevm/forge` may stop drawing on a newer protocol too. The "do" pattern stays correct in both cases.

## Learn more

- [Handle values from before the fork](handle-values-from-before-the-fork.md): `forkUnknown` and the policies for
  values that the fork did not compute.
- [Switch forks and snapshots](switch-forks-and-snapshots.md): several forks in one test.
- [Chains and RPC](../../reference/chains-and-rpc.md): the built-in chains, groups, and endpoints.
- [Give a contract its FHEVM stack](give-a-contract-its-fhevm-stack.md): deploy a contract on a chain that the
  `ZamaConfig` of your `@fhevm/solidity` does not list.
- The [API reference](../../../reference/) of `@fhevm/forge`.
- [Contract addresses](https://docs.zama.org/protocol/solidity-guides/smart-contract/configure/contract_addresses), in
  the protocol docs.
