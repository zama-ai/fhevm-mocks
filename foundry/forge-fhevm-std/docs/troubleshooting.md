# Troubleshooting

Each entry gives the symptom, as Forge prints it, then the cause and the fix.

## `vm.expectRevert` does not catch a revert of the library

**Symptom.** A test expects a revert of a function of `@fhevm/forge`, and fails with one of these messages, although
the function does revert:

- `next call did not revert as expected`, for an SDK function, as `decryptPublic` or `plaintextOf`;
- `call didn't revert at a lower depth than cheatcode call depth`, for an accessor, as `uint32At` of `Plaintexts`.

**Cause.** These functions are internal: they run inside the test, not as a call. `vm.expectRevert` applies to the
next call, and by default accepts only the revert of a call.

**Fix.** The reference page of each function says which case applies, with a flag:

- [`sdk-call`](reference/flags.md#sdk-call): call the function through an external function of the test.
- [`internal-revert`](reference/flags.md#internal-revert): add
  `/// forge-config: default.allow_internal_expect_revert = true` above the test.

[SDK functions and cheatcodes](concepts/sdk-functions-and-cheatcodes.md) explains both cases, with an example of each.

## A fork test fails with `UNSUPPORTED PROTOCOL VERSION`

**Symptom.** `fhevm.createSelectFork` reverts with a message box titled `UNSUPPORTED PROTOCOL VERSION`. The box names a
contract of the chain, as `ACL`, the version that the contract reports, and the versions that the release of
`@fhevm/forge` accepts. A fork test that passed before can fail this way with no change to the test or to the
project.

**Cause.** The FHEVM protocol evolves in generations, and each network runs one generation at a time. A release of
`@fhevm/forge` supports the contracts of its own generation, N, and of the generation before it, N-1, which the
library upgrades in the fork. When Zama upgrades a network, as the testnet, to generation N+1, the contracts of the
chain report versions that the release does not know. A test that forks the latest block of that network then meets
the new contracts, and the library refuses them: proofs built for generation N would not match the contracts of
generation N+1, and would fail far from the fork.

**Fix.**

1. Upgrade `@fhevm/forge` to the release of generation N+1, with the method you installed the library with:
   [Installation](installation.md) gives each one.
2. Until you can upgrade, fork at a block from before the network upgrade, with
   `fhevm.createSelectFork(chain, block)`: at that block, the contracts of the chain are still of generation N. A
   block that old needs an endpoint that serves the state of old blocks, an archive node: a public endpoint serves
   recent blocks only. [Run in CI](guides/run-in-ci.md#keep-a-public-endpoint-under-its-rate-limit) explains the
   difference.

A test that forks the latest block always meets the current generation of the network. Upgrade `@fhevm/forge` when
the network upgrades, or pin the block of each fork test.

## The next SDK call fails with `FORK DRIFT`

**Symptom.** After a fork, the first call to the library, as `encryptUint32` or `decryptPublic`, reverts with a
message box titled `FORK DRIFT`. The box names the fork that is active, and the fork that the library last switched
to.

**Cause.** The test forked or switched the chain through `vm`, as `vm.createSelectFork` or `vm.selectFork`, and not
through `fhevm`. The library did not prepare the FHEVM contracts of that fork, and does not know them: it refuses to
encrypt against them or to decrypt from them.

**Fix.** Fork, switch and roll through the [`fhevm` cheatcodes](reference/flags.md#fork-cheatcode):
`fhevm.createSelectFork(getFhevmChain("testnet", "sepolia"), block)` instead of `vm.createSelectFork(url, block)`, and
`fhevm.selectFork(id)` instead of `vm.selectFork(id)`. Use `vm` for everything else.
[Local and forked stacks](concepts/local-and-forked-stacks.md) explains why the library must see each fork.

## A fork has no RPC URL

**Symptom.** `getFhevmChain`, `cleartextChain` or `fhevm.createSelectFork` reverts with one of these message boxes:

| Title | Cause | Fix |
| --- | --- | --- |
| `NO RPC URL FOR ALIAS` | The run gives no URL for the alias: no entry in `[rpc_endpoints]`, no `<ALIAS>_RPC_URL` variable, and no built-in URL, as for `cleartextChain("arbitrum")` | Set `<ALIAS>_RPC_URL`, as `ARBITRUM_RPC_URL`, in the environment or in `.env`, or declare the alias in `[rpc_endpoints]` of `foundry.toml` |
| `RPC ALIAS DECLARED BUT UNREADABLE` | `foundry.toml` declares the alias with a variable that is not set, as `sepolia = "${SEPOLIA_RPC_URL}"` with no `SEPOLIA_RPC_URL` | Set the variable, or remove the entry: the library never replaces a declared alias with its built-in URL |
| `NO RPC URL` | `fhevm.createSelectFork` or `fhevm.createFork` got a `FhevmChain` with an empty `rpcUrl`, as a chain built by hand | Pass a chain from `getFhevmChain(group, alias)`, which always fills in the URL, or set `rpcUrl` |

[Chains and RPC](reference/chains-and-rpc.md#find-the-rpc-url) gives the order in which the library looks for a URL.
