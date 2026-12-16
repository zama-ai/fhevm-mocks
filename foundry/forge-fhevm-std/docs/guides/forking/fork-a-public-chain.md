---
title: Fork a public chain
description: Fork Sepolia or Ethereum mainnet in a test, choose the FHEVM group, the RPC URL and the block, or let forge test --fork-url fork for you.
---

# Fork a public chain

A fork test runs your contracts against the FHEVM protocol that Sepolia or Ethereum mainnet deploys. The library uses
the deployed protocol as it is and records the cleartext of each FHE operation that runs on the fork. The test then
encrypts, calls, and decrypts as it does in memory.

## Fork in `setUp`

Call `fhevm.createSelectFork` with the chain that `getFhevmChain` returns:

<!-- source: test/fork/SepoliaFHETestAdd.t.sol#forkSepolia -->

```solidity
// The library prepares the fork's stack at the first library call: nothing else to set up.
fhevm.createSelectFork(getFhevmChain("sepolia"), forkBlock);
```

`getFhevmChain("sepolia")` returns the Sepolia stack of the `testnet` group, the default group of `sepolia`: the chain
id, the RPC URL, and the FHEVM contract addresses. The block number is optional but advised: see
[Pin the block](#pin-the-block).

`fhevm` is a member of the test contract, like `vm`, so a test that inherits `TestFhevm` needs no import.

> [!WARNING]
> Fork with `fhevm.createSelectFork`, never `vm.createSelectFork`: after a fork through `vm`, the next library call
> reverts with `FORK DRIFT`.

After the fork, the test runs on Sepolia:

<!-- source: test/fork/SepoliaFHETestAdd.t.sol#addAndDecrypt -->

```solidity
function test_addToAnExistingValueAndDecrypt() public {
    vm.skip(!forked);

    // Stored before the fork, so the test must state its cleartext.
    euint32 current = FHE_TEST.getEuint32Of(SENDER);
    forkUnknown(current, 1000);

    (externalEuint32 input, bytes memory proof) = encryptUint32(337, address(FHE_TEST), SENDER);

    vm.prank(SENDER);
    FHE_TEST.addEuint32(input, proof, 337, true); // true: the sum is publicly decryptable

    assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1337);
}
```

`FHE_TEST` is the `FHETest` contract deployed on Sepolia, and `SENDER` is an account that stored a value in it before
the fork. `forked` is true when `setUp` forked. Set `SEPOLIA_RPC_URL` to your Sepolia endpoint before you run the test.

## Choose the chain and the group

A group is one FHEVM network. The built-in table holds `mainnet` and `testnet`. One chain can carry several groups'
stacks when the test registers another stack with `setFhevmChain`. With one argument, `getFhevmChain` uses the alias's
default group.

| Call | Chain | Group |
| --- | --- | --- |
| `getFhevmChain("mainnet")` | Ethereum mainnet | `mainnet` |
| `getFhevmChain("sepolia")` | Sepolia | `testnet`, the default group of `sepolia` |
| `getFhevmChain("testnet", "sepolia")` | Sepolia | `testnet` |

To change an alias's default group, call `setDefaultFhevmGroup(alias, group)`.
[Chains and RPC](../../reference/chains-and-rpc.md) lists every alias and group.

## Fork a chain that the table does not list

Zama deploys FHEVM on new chains between `@fhevm/forge` versions, so the installed table can miss a chain that runs
FHEVM. To fork that chain, register its stack with `setFhevmChain`, using the addresses from the protocol's
[contract addresses](https://docs.zama.org/protocol/solidity-guides/smart-contract/configure/contract_addresses) page.

The example below uses BNB Smart Chain mainnet, chain 56. This version's table lists it; suppose it does not, as in an
earlier version:

<!-- source: test/fork/UnlistedChainBnbMainnet.t.sol#registerMissingChain -->

```solidity
/// Registers the BNB Smart Chain mainnet stack when the installed table does not list it.
function _registerBnbMainnet() internal {
    FhevmChainData memory bnbMainnet = FhevmChainData({
        fhevmGroup: "mainnet",
        chainId: 56,
        rpcUrl: "", // empty: use the `bnb_smart_chain` alias's RPC URL, as for a built-in chain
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

function _hasStack(FhevmChain[] memory stacks, string memory group) internal pure returns (bool) {
    for (uint256 i = 0; i < stacks.length; i++) {
        if (keccak256(bytes(stacks[i].fhevmGroup)) == keccak256(bytes(group))) return true;
    }
    return false;
}
```

Call `_registerBnbMainnet()` in `setUp`, then fork as for a built-in chain:
`fhevm.createSelectFork(getFhevmChain("mainnet", "bnb_smart_chain"))`. `_hasStack` is test code, not library code. Once
a version lists the chain, the guard skips the registration and the test uses the built-in stack unchanged.

- **Do** register the chain under its forge-std alias, such as `bnb_smart_chain` for chain 56, and only when the table
  has no stack of the group for that chain id.
- **Do** leave `kmsGeneration` at the zero address unless the chain is its group's canonical chain: Ethereum for
  `mainnet`, Sepolia for `testnet`. `setFhevmChain` reverts on any other chain that sets it.
- **Avoid** an unguarded registration under another alias. In a group, a chain id has one alias, so once a later
  version lists the chain, the registration reverts:

<!-- source: test/fork/UnlistedChainBnbMainnet.t.sol#avoidOtherAlias -->

```solidity
function test_AVOID_registerAListedChainUnderAnotherAlias_reverts() public {
    FhevmChain memory bnbMainnet = getFhevmChain("mainnet", "bnb_smart_chain");

    vm.expectRevert(
        bytes(
            'StdFhevmChains setFhevmChain(string,FhevmChainData): Chain ID 56 already used by "bnb_smart_chain" in FHEVM group "mainnet".'
        )
    );
    this.setFhevmChainExternally("bsc", bnbMainnet); // "bsc" is not the forge-std alias of chain 56
}
```

An unguarded registration under the forge-std alias does not revert. Instead, it replaces the built-in stack with
addresses that the test copied, which can be out of date.

When your `@fhevm/solidity`'s `ZamaConfig` does not list the chain either, a production contract cannot deploy on the
fork. See [Test on a chain without FHEVM](test-on-a-chain-without-fhevm.md) for why, and
[Give a contract its FHEVM stack](give-a-contract-its-fhevm-stack.md) to deploy it anyway.

### Name the chains that run no FHEVM

A chain missing from the table can still run FHEVM, and a later `@fhevm/forge` version can list it. A helper that
falls back to the cleartext stack for any unlisted chain then switches stack silently. Name the chains that run no
FHEVM one by one, and send any other chain to `getFhevmChain`.

In the examples, `foo` is a chain with chain id `0xdeadbeef`, and `_registerFoo` registers its stack with
`setFhevmChain`, as an upgrade that lists `foo` would.

{% tabs %}
{% tab title="Do" %}
<!-- source: test/examples/chains/NoFhevmChains.t.sol#doNamed -->
```solidity
function _chainOf(string memory chainAlias) internal returns (FhevmChain memory) {
    bytes32 a = keccak256(bytes(chainAlias));
    if (a == keccak256("arbitrum") || a == keccak256("base")) return cleartextChain(chainAlias);
    return getFhevmChain(chainAlias); // reverts on an FHEVM chain that the table does not list
}

function test_DO_namedNoFhevmChains_revertOnAChainMissingFromTheTable() public {
    vm.expectRevert(
        bytes('StdFhevmChains getFhevmChain(string): Chain with alias "foo" not found in any FHEVM group.')
    );
    this.chainOfExternally("foo");
}
```
{% endtab %}
{% tab title="Avoid" %}
<!-- source: test/examples/chains/NoFhevmChains.t.sol#avoidSwitch -->
```solidity
function _chainOfAvoid(uint256 chainId, string memory chainAlias) internal returns (FhevmChain memory) {
    FhevmChain[] memory stacks = getFhevmChains(chainId);
    return stacks.length == 0 ? cleartextChain(chainAlias) : stacks[0];
}

function test_AVOID_missingFromTheTableReadAsNoFhevm_switchesStackSilently() public {
    FhevmChain memory before = _chainOfAvoid(FOO_CHAIN_ID, "foo");
    assertEq(before.fhevmGroup, "local");

    _registerFoo();

    FhevmChain memory afterUpgrade = _chainOfAvoid(FOO_CHAIN_ID, "foo");
    assertEq(afterUpgrade.fhevmGroup, "mainnet"); // another stack, and no error
    assertNotEq(afterUpgrade.acl, before.acl);
}
```
{% endtab %}
{% endtabs %}

With the named list, an unlisted FHEVM chain fails loudly: register its stack, and the helper returns it.

## Set the RPC URL

The alias, such as `sepolia`, also names the RPC URL. `getFhevmChain` takes the first URL it finds, in this order:

1. The `rpcUrl` of a chain registered with `setFhevmChain`, when that field is not empty.
2. The alias in the `[rpc_endpoints]` section of `foundry.toml`.
3. The environment variable `<ALIAS>_RPC_URL`, with the alias in upper case, such as `SEPOLIA_RPC_URL`.
4. A built-in public endpoint, for the chains that have one.

If no step gives a URL, `getFhevmChain` reverts with an error that names the alias and the variable.

To read the URLs from the environment, declare the aliases with variables:

```toml
[rpc_endpoints]
sepolia = "${SEPOLIA_RPC_URL}"
mainnet = "${MAINNET_RPC_URL}"
```

> [!NOTE]
> A declared alias wins over the environment variable. If it names an unset variable, `getFhevmChain` reverts: the
> library never falls back to the built-in endpoint.

The built-in endpoints are shared, and they rate-limit a suite of fork tests quickly. Use your own endpoint for a real
suite.

To skip a fork test when the run gives no URL, check the variable in `setUp`, for example
`bytes(vm.envOr("SEPOLIA_RPC_URL", string(""))).length == 0`, and return before the fork. Then call `vm.skip` in the
test, as the test above does with `forked`. [Run in CI](../run-in-ci.md) shows a complete test.

## Pin the block

Give the block number as the second argument of `fhevm.createSelectFork`. Forge caches a pinned block's state on disk,
so later runs read it from the cache, not the endpoint. Without a block number, Forge forks the latest block and caches
nothing that a later run can use.

> [!NOTE]
> Public endpoints often serve only recent blocks. To pin an old block, use an endpoint that serves archive state.

## Let `forge test --fork-url` fork

With `--fork-url`, Forge starts every test on a fork, before any constructor runs. The library deploys nothing on that
fork. It finds the stack at the first call that names a contract:

<!-- source: test/forkurl/ForkUrl.t.sol#forkUrlFlow -->

```solidity
function test_theDappResolvesTheStackAndTheFlowWorks() public onlyForkUrl {
    FhevmChain memory sepolia = getFhevmChain("testnet", "sepolia");
    euint32 unknownEuint32 = FHE_TEST.getEuint32Of(SENDER);

    // The first library call: it reads FHE_TEST's coprocessor configuration to find the stack.
    (externalEuint32 input, bytes memory proof) = encryptUint32(337, address(FHE_TEST), SENDER);
    assertEq(LibFhevmProtocol.currentConfig().acl, sepolia.acl, "resolved from the dApp");

    // The value was stored before the fork: state what it reads as.
    uint32 knownEuint32 = 1000;
    forkUnknown(unknownEuint32, knownEuint32);

    vm.prank(SENDER);
    FHE_TEST.addEuint32(input, proof, 337, true); // true: the sum is publicly decryptable

    assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), knownEuint32 + 337);
}
```

`onlyForkUrl` is a test modifier that skips the test unless it runs on a fork of Sepolia.
`LibFhevmProtocol.currentConfig()` returns the stack that the library points at. Run the suite with the fork URL, and
add `--fork-block-number` to pin the block:

```sh
forge test --fork-url "$SEPOLIA_RPC_URL" --fork-block-number "$SEPOLIA_FORK_BLOCK"
```

- Use `--fork-block-number`, not `--block-number`. `--block-number` forks the latest block, changes only
  `block.number`, and leaves Forge nothing to cache.
- Sepolia carries two groups. If the first library call names no contract, it reverts, because the library cannot
  choose the group. Name a contract in that call, such as `encryptUint32(5, address(counter), alice)`, or fork with
  `fhevm.createSelectFork(getFhevmChain("testnet", "sepolia"))` instead.
- `--fork-url` applies to every test of the run. Use `--match-path` or `--no-match-path` to keep the in-memory tests
  out.

## The HCU allowlist is off

A chain's `HCULimit` contract can keep an allowlist of the contracts that may compute. When it is on, an FHE operation
from a contract not on the list reverts with `CallerNotAllowlisted`. Zama administers the allowlist on each chain: the
ACL owner switches it on or off and admits contracts.

In `@fhevm/forge`, the allowlist is always off. The in-memory stack starts with it off, and `fhevm.createSelectFork`
switches it off on the fork before your test runs. You can build and test a dApp before Zama admits it. The switch
happens on the local fork only: Forge sends nothing to the chain.

On the real chain, the allowlist still applies. If Zama has switched it on and your contract is not on the list, every
FHE operation of your contract reverts with `CallerNotAllowlisted`, even though the same code passes on a fork.

> [!WARNING]
> A passing fork test does not prove that your contract can compute on the real chain. Before you deploy, ask Zama
> whether the target chain's allowlist is on, and if it is, ask Zama to admit your contract.

## Fork a chain on a newer protocol

A public chain can upgrade its protocol before you upgrade `@fhevm/forge`. `fhevm.createSelectFork` accepts such a
stack only after a self-check on the fork that encrypts an input, adds two values, and decrypts the result both ways.
The fork then logs one `FUTURE PROTOCOL` warning, visible from `forge test -vv` up. If the self-check fails,
`fhevm.createSelectFork` reverts with a `FUTURE PROTOCOL REFUSED` message that names the failing step:
[Troubleshooting](../../troubleshooting.md#a-fork-test-fails-with-future-protocol-refused) explains it. In both cases,
upgrade `@fhevm/forge`.

### Set the seed after the fork

The self-check draws from Forge's random generator (`vm.randomUint`), and Forge does not rewind it. On a newer
protocol, a seed set before the fork gives other values after the fork.

{% tabs %}
{% tab title="Do" %}
<!-- source: test/fork/FutureClassification.t.sol#seedAfterFork -->
```solidity
fhevm.createSelectFork(chain, blockNumber);
vm.setSeed(SEED); // the fork is prepared: nothing draws from the generator any more
```
{% endtab %}
{% tab title="Avoid" %}
<!-- source: test/fork/FutureClassification.t.sol#avoidSeedBeforeFork -->
```solidity
vm.setSeed(SEED);
fhevm.createSelectFork(chain, blockNumber); // the self-check draws from the generator
uint256 value = vm.randomUint(); // not the seed's first value
```
{% endtab %}
{% endtabs %}

A fork on a supported protocol draws nothing, and a later version may stop drawing on a newer one too. Setting the seed
after the fork stays correct in every case.

## Learn more

- [Handle values from before the fork](handle-values-from-before-the-fork.md)
- [Switch forks and snapshots](switch-forks-and-snapshots.md)
- [Chains and RPC](../../reference/chains-and-rpc.md)
- [API reference](../../../reference/)
