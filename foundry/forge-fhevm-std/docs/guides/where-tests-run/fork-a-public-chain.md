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
// One line: fork, and name the stack the fork is on. The SDK prepares it (signers, replay,
// protocol) at the first call below; nothing else to set up.
FhevmChain memory sepolia = ForkBlocks.withPrivateRpc(getFhevmChain("testnet", "sepolia"), "sepolia");
fhevm.createSelectFork(sepolia, ForkBlocks.pinnedOrRecent(sepolia.rpcUrl, "SEPOLIA_FORK_BLOCK"));
```

`getFhevmChain("testnet", "sepolia")` returns the Sepolia stack: the chain id, the RPC URL, and the addresses of the
FHEVM contracts. `fhevm.createSelectFork` forks Sepolia and points the library at that stack. The test also uses
`ForkBlocks`, a helper of this repository: in your own test, write
`fhevm.createSelectFork(getFhevmChain("testnet", "sepolia"))`, with a block number as an optional second argument.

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
- The [API reference](../../../reference/) of `@fhevm/forge`.
- [Contract addresses](https://docs.zama.org/protocol/solidity-guides/smart-contract/configure/contract_addresses), in
  the protocol docs.
