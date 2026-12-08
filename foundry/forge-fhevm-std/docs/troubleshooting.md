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
library upgrades in the fork. A network on a newer generation is accepted after a self-check, with a warning:
[Fork a chain on a newer protocol](guides/where-tests-run/fork-a-public-chain.md#fork-a-chain-on-a-newer-protocol).
The library refuses the stack with this box when a contract reports a version it cannot place: older than
generation N-1, a version it cannot read, or a contract name it does not know. It also refuses a stack whose
contracts are not all of one generation, as some at N-1 and the others at N.

**Fix.**

1. Fork at a block where every contract of the chain reports a version of generation N or N-1, with
   `fhevm.createSelectFork(chain, block)`. A block that old needs an endpoint that serves the state of old blocks,
   an archive node: a public endpoint serves recent blocks only.
   [Run in CI](guides/run-in-ci.md#keep-a-public-endpoint-under-its-rate-limit) explains the difference.
2. If the box names a contract that the chain upgraded after the release of `@fhevm/forge`, upgrade `@fhevm/forge`,
   with the method you installed the library with: [Installation](installation.md) gives each one.

## A fork test fails with `FUTURE PROTOCOL REFUSED`

**Symptom.** `fhevm.createSelectFork` reverts with a message box titled `FUTURE PROTOCOL REFUSED`. The box lists the
contracts of the chain that are newer than the release of `@fhevm/forge`, and names the step that failed, as
`CheckKmsProofRefused`, with its revert data.

**Cause.** The chain runs a newer protocol than the release. The library accepts such a stack only after a
self-check on the fork: it encrypts an input, adds two values, and decrypts the result both ways. One step of that
setup or of the self-check failed: the newer contracts of the chain refused it, accepted what they should refuse, or
hold a state that the library cannot use. The proofs and the values that the library builds would not match the
chain. Nothing in the test can change that.

**Fix.**

1. Upgrade `@fhevm/forge` to a release that supports the protocol of the chain, with the method you installed the
   library with: [Installation](installation.md) gives each one.
2. Until you can upgrade, fork at a block from before the network upgrade, with
   `fhevm.createSelectFork(chain, block)`. That block also needs an archive node, as above.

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

## A fork knows a handle that the test computed in memory

**Symptom.** On a fork of a chain without FHEVM, as Arbitrum, `hasPlaintext` returns true for a handle that the test
computed in memory before the fork, and `plaintextOf` returns its value.

**Cause.** The test used FHEVM before its first fork: an SDK function, or a contract that uses FHE. Forge starts the
fork with the accounts that the test used in memory, and on such a fork the stack of the library is at the same
addresses as the in-memory stack. This version of the library cannot remove what Forge carries into the fork.

**Fix.** Select the fork in `setUp`, or as the first statement of the test, before any SDK call and before any call
to a contract that uses FHE, and compute on the fork every value that the test checks on the fork.
[Use FHEVM after the first fork](concepts/local-and-forked-stacks.md#use-fhevm-after-the-first-fork) lists what to do and what to avoid.

## A second fork fails with `ENTRY NAMES A CONTRACT THAT IS NOT THERE`

**Symptom.** A test forks a chain without FHEVM a second time, with a `local` entry from `cleartextChain`. The first
fork worked. The second `fhevm.createSelectFork` reverts with a message box titled
`ENTRY NAMES A CONTRACT THAT IS NOT THERE`, for the `acl` or the `inputVerifier` of the entry.

**Cause.** The test used FHEVM before its first fork. The later fork starts with the part of the in-memory stack that
the test used, and the library refuses a stack that is only partly there.

**Fix.** Select the fork in `setUp`, or as the first statement of the test, before any SDK call and before any call
to a contract that uses FHE, and compute on the fork every value that the test checks on the fork.
[Use FHEVM after the first fork](concepts/local-and-forked-stacks.md#use-fhevm-after-the-first-fork) lists what to do and what to avoid.

## A fork of an anvil node fails with `ENTRY NAMES A CONTRACT THAT IS NOT A HOST CONTRACT`

**Symptom.** `fhevm.createSelectFork` of an anvil node reverts with a message box titled
`ENTRY NAMES A CONTRACT THAT IS NOT A HOST CONTRACT`. The node already holds the stack of the library, from an earlier
run or from another test contract of the same run.

**Cause.** The test used FHEVM before its first fork. The stack on the node and the in-memory stack share their
addresses, but not the contracts behind them, and the fork starts with the part of the in-memory stack that the test
used. A use of FHEVM before the first fork is not supported, and its results are undefined.

**Fix.** Select the fork in `setUp`, or as the first statement of the test, before any SDK call and before any call
to a contract that uses FHE, and compute on the fork every value that the test checks on the fork.
[Use FHEVM after the first fork](concepts/local-and-forked-stacks.md#use-fhevm-after-the-first-fork) lists what to do and what to avoid.

## The first fork fails with `NonIncreasingKmsContextId`

**Symptom.** `fhevm.createSelectFork` of a chain without FHEVM, as Arbitrum, reverts with the error
`NonIncreasingKmsContextId`, not with a message box of the library.

**Cause.** The test decrypted a value in memory, with `decryptPublic` or `decrypt`, before its first fork. Forge starts
the fork with the KMS context that the decryption read in memory, and the stack that the library deploys on the fork
cannot open its own KMS context.

**Fix.** Select the fork in `setUp`, or as the first statement of the test, before any SDK call and before any call
to a contract that uses FHE, and compute on the fork every value that the test checks on the fork.
[Use FHEVM after the first fork](concepts/local-and-forked-stacks.md#use-fhevm-after-the-first-fork) lists what to do and what to avoid.

## A fork has no RPC URL

**Symptom.** `getFhevmChain`, `cleartextChain` or `fhevm.createSelectFork` reverts with one of these message boxes:

| Title | Cause | Fix |
| --- | --- | --- |
| `NO RPC URL FOR ALIAS` | The run gives no URL for the alias: no entry in `[rpc_endpoints]`, no `<ALIAS>_RPC_URL` variable, and no built-in URL, as for `cleartextChain("arbitrum")` | Set `<ALIAS>_RPC_URL`, as `ARBITRUM_RPC_URL`, in the environment or in `.env`, or declare the alias in `[rpc_endpoints]` of `foundry.toml` |
| `RPC ALIAS DECLARED BUT UNREADABLE` | `foundry.toml` declares the alias with a variable that is not set, as `sepolia = "${SEPOLIA_RPC_URL}"` with no `SEPOLIA_RPC_URL` | Set the variable, or remove the entry: the library never replaces a declared alias with its built-in URL |
| `NO RPC URL` | `fhevm.createSelectFork` or `fhevm.createFork` got a `FhevmChain` with an empty `rpcUrl`, as a chain built by hand | Pass a chain from `getFhevmChain(group, alias)`, which always fills in the URL, or set `rpcUrl` |

[Chains and RPC](reference/chains-and-rpc.md#find-the-rpc-url) gives the order in which the library looks for a URL.

## The build fails with `There are more than 256 warnings`

**Symptom.** `forge build` or `forge test` stops with `Error: Compiler run failed:`, followed by one line and no file
name:

```text
Warning (4591): There are more than 256 warnings. Ignoring the rest.
```

The build turns warnings into errors, with `deny = "warnings"` in `foundry.toml` or `--deny warnings` on the command
line. A build that passed starts to fail when one more test contract is added. Without `deny`, Forge prints the
same line and the build passes.

**Cause.** The project has too many test contracts for solc's count of warnings, not a defect.

- Every test contract that inherits `TestFhevm` carries the runtime of `@fhevm/forge`, about 440 KB, because the
  constructor of `TestFhevm` installs that runtime with `vm.etch`. Most of it is the bytecode of the FHEVM host
  contracts that the library deploys.
- solc therefore warns that each test contract is too large for a real chain: once for its initcode (warning 3860),
  and once more for its code (warning 5574) when the test itself is large. The sizes do no harm: a test contract is
  never deployed on a chain, and `vm.etch` does not apply the size limit.
- Forge hides these size warnings by default. solc still counts them, stops listing warnings after 256, and adds
  warning 4591, which Forge does not hide.

At one or two warnings per test contract, a project reaches 256 somewhere between about 130 and 256 test contracts.

**Fix.** Add `"too-many-warnings"`, Forge's name for warning 4591, to `ignored_error_codes` in `foundry.toml`, after
Forge's four defaults:

```toml
[profile.default]
ignored_error_codes = ["license", "code-size", "init-code-size", "transient-storage", "too-many-warnings"]
```

- Write the four defaults out. Setting `ignored_error_codes` replaces Forge's list: without `"code-size"` and
  `"init-code-size"`, the size warning of every test contract fails a build with `deny`.
- Keep `deny = "warnings"` if the project uses it. solc lists the warnings about your code before the size
  warnings, so they still fail the build.
