# Troubleshooting

Find the message Forge printed. Each entry gives the cause and a fix.

## `vm.expectRevert` does not catch a revert of the library

**Symptom.** A test expects a revert of an `@fhevm/forge` function and fails with one of these messages, although the
function does revert:

- `next call did not revert as expected`, for an SDK function such as `decryptPublic` or `plaintextOf`.
- `call didn't revert at a lower depth than cheatcode call depth`, for an accessor such as `Plaintexts`'s `uint32At`.

**Cause.** These functions are internal, not calls, and `vm.expectRevert` applies to the next call.

**Fix.** Call an SDK function through an external function of the test. For an accessor, add
`/// forge-config: default.allow_internal_expect_revert = true` above the test.
[Test permissions and reverts](guides/testing/test-permissions-and-reverts.md) shows both.

## A fork test fails with `UNSUPPORTED PROTOCOL VERSION`

**Symptom.** `fhevm.createSelectFork` reverts with a message box titled `UNSUPPORTED PROTOCOL VERSION`. The box names a
chain contract, such as `ACL`, the version it reports, and the versions that this `@fhevm/forge` release accepts. A
fork test that passed before can fail this way with no change to the project.

**Cause.** A release supports its own protocol generation, N, and the one before, N-1, which the library upgrades in
the fork. A newer generation goes through a self-check instead: see
[Fork a chain on a newer protocol](guides/forking/fork-a-public-chain.md#fork-a-chain-on-a-newer-protocol). This box
appears when a contract is older than N-1, reports a version or name the library can't read, or when the chain mixes
generations.

**Fix.**

1. Fork at a block where every chain contract reports generation N or N-1, with `fhevm.createSelectFork(chain, block)`.
   An old block needs an archive node: a public endpoint serves recent blocks only.
   [Run in CI](guides/run-in-ci.md#keep-a-public-endpoint-under-its-rate-limit) explains the difference.
2. If the chain upgraded the named contract after this release, upgrade `@fhevm/forge`.
   [Installation](installation.md) gives each install method.

## A fork test fails with `FUTURE PROTOCOL REFUSED`

**Symptom.** `fhevm.createSelectFork` reverts with a message box titled `FUTURE PROTOCOL REFUSED`. The box lists the
chain contracts that are newer than the `@fhevm/forge` release, and names the failed step, such as
`CheckKmsProofRefused`, with its revert data.

**Cause.** The chain runs a newer protocol, and the library's self-check on the fork failed, so its proofs and values
would not match the chain. [Fork a chain on a newer protocol](guides/forking/fork-a-public-chain.md#fork-a-chain-on-a-newer-protocol)
describes the self-check.

**Fix.**

1. Upgrade `@fhevm/forge` to a release that supports the chain's protocol. [Installation](installation.md) gives each install
   method.
2. Until you can upgrade, fork at a block from before the network upgrade, with `fhevm.createSelectFork(chain, block)`.
   That block also needs an archive node.

## The next SDK call fails with `FORK DRIFT`

**Symptom.** After a fork, the first library call, such as `encryptUint32` or `decryptPublic`, reverts with a message
box titled `FORK DRIFT`. The box names the active fork and the fork that the library last switched to.

**Cause.** The test forked or switched the chain through `vm`, not through `fhevm`, so the library never prepared that
fork's FHEVM contracts.

**Fix.** Fork, switch, and roll through the [`fhevm` cheatcodes](reference/flags.md#fork-cheatcode):
`fhevm.createSelectFork(getFhevmChain("testnet", "sepolia"), block)` instead of `vm.createSelectFork(url, block)`, and
`fhevm.selectFork(id)` instead of `vm.selectFork(id)`. Use `vm` for everything else.
[Local and forked stacks](concepts/local-and-forked-stacks.md#fork-through-fhevm-not-through-vm) explains why.

## A fork knows a handle that the test computed in memory

**Symptom.** On a fork of a chain without FHEVM, such as Arbitrum, `hasPlaintext` returns true for a handle that the
test computed in memory before the fork, and `plaintextOf` returns its value.

**Cause.** The test used FHEVM before its first fork, and Forge carries the in-memory stack into the fork, at the same
addresses. The library cannot remove it.

**Fix.** Select the fork in `setUp` or as the test's first statement, before any FHEVM use, and compute on the fork
every value that the test checks there.
[Fork before any use of FHEVM](guides/forking/test-on-a-chain-without-fhevm.md#fork-before-any-use-of-fhevm) lists
what to do and what to avoid.

## A second fork fails with `ENTRY NAMES A CONTRACT THAT IS NOT THERE`

**Symptom.** A test forks a chain without FHEVM a second time, with a `local` entry from `cleartextChain`. The first fork
worked. The second `fhevm.createSelectFork` reverts with a message box titled `ENTRY NAMES A CONTRACT THAT IS NOT THERE`,
for the entry's `acl` or `inputVerifier`.

**Cause.** The test used FHEVM before its first fork, so the later fork starts with part of the in-memory stack, and the
library refuses a partial stack.

**Fix.** Select the fork in `setUp` or as the test's first statement, before any FHEVM use, and compute on the fork
every value that the test checks there.
[Fork before any use of FHEVM](guides/forking/test-on-a-chain-without-fhevm.md#fork-before-any-use-of-fhevm) lists
what to do and what to avoid.

## A fork of an anvil node fails with `ENTRY NAMES A CONTRACT THAT IS NOT A HOST CONTRACT`

**Symptom.** `fhevm.createSelectFork` of an anvil node reverts with a message box titled
`ENTRY NAMES A CONTRACT THAT IS NOT A HOST CONTRACT`. The node already holds the library's stack, from an earlier run or
from another test contract of the same run.

**Cause.** The test used FHEVM before its first fork, so the fork mixes the node's stack with part of the in-memory stack
at the same addresses. This use is not supported, and its results are undefined.

**Fix.** Select the fork in `setUp` or as the test's first statement, before any FHEVM use, and compute on the fork
every value that the test checks there.
[Fork before any use of FHEVM](guides/forking/test-on-a-chain-without-fhevm.md#fork-before-any-use-of-fhevm) lists
what to do and what to avoid.

## The first fork fails with `NonIncreasingKmsContextId`

**Symptom.** `fhevm.createSelectFork` of a chain without FHEVM, such as Arbitrum, reverts with the error
`NonIncreasingKmsContextId`, not with a message box of the library.

**Cause.** The test decrypted a value in memory before its first fork, and Forge carries that KMS context into the fork,
so the library's stack cannot open its own.

**Fix.** Select the fork in `setUp` or as the test's first statement, before any FHEVM use, and compute on the fork
every value that the test checks there.
[Fork before any use of FHEVM](guides/forking/test-on-a-chain-without-fhevm.md#fork-before-any-use-of-fhevm) lists
what to do and what to avoid.

## A fork has no RPC URL

**Symptom.** `getFhevmChain`, `cleartextChain` or `fhevm.createSelectFork` reverts with one of these message boxes:

| Title | Cause | Fix |
| --- | --- | --- |
| `NO RPC URL FOR ALIAS` | The run gives no URL for the alias: no `[rpc_endpoints]` entry, no `<ALIAS>_RPC_URL` variable, and no built-in URL, such as for `cleartextChain("arbitrum")` | Set `<ALIAS>_RPC_URL`, such as `ARBITRUM_RPC_URL`, in the environment or in `.env`, or declare the alias in `foundry.toml`'s `[rpc_endpoints]` |
| `RPC ALIAS DECLARED BUT UNREADABLE` | `foundry.toml` declares the alias with an unset variable, such as `sepolia = "${SEPOLIA_RPC_URL}"` with no `SEPOLIA_RPC_URL` | Set the variable, or remove the entry: the library never replaces a declared alias with its built-in URL |
| `NO RPC URL` | `fhevm.createSelectFork` or `fhevm.createFork` got a `FhevmChain` with an empty `rpcUrl`, such as a hand-built chain | Pass a chain from `getFhevmChain(group, alias)`, which always fills in the URL, or set `rpcUrl` |

[Chains and RPC](reference/chains-and-rpc.md#find-the-rpc-url) gives the order in which the library looks for a URL.

## The build fails with `There are more than 256 warnings`

**Symptom.** `forge build` or `forge test` stops with `Error: Compiler run failed:`, followed by one line and no file
name:

```text
Warning (4591): There are more than 256 warnings. Ignoring the rest.
```

It happens only when the build denies warnings, with `deny = "warnings"` in `foundry.toml` or `--deny warnings`, often
after one more test contract is added, somewhere between about 130 and 256 test contracts.

**Cause.** Each test contract that inherits `TestFhevm` carries the library's runtime, about 440 KB, so solc emits one or
two size warnings per contract (3860 and 5574). Forge hides those, but solc stops listing warnings after 256 and adds
warning 4591, which Forge does not hide. The sizes do no harm: a test contract is never deployed on a chain.

**Fix.** Add `"too-many-warnings"`, Forge's name for warning 4591, to `ignored_error_codes` in `foundry.toml`, after
Forge's four defaults:

```toml
[profile.default]
ignored_error_codes = ["license", "code-size", "init-code-size", "transient-storage", "too-many-warnings"]
```

- Write the four defaults out: setting `ignored_error_codes` replaces Forge's list, and without `"code-size"` and
  `"init-code-size"` every test contract fails a build with `deny`.
- Keep `deny = "warnings"` if the project uses it. solc lists warnings about your code before the size warnings, so
  they still fail the build.
