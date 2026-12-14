---
title: Run in CI
description: Write fork tests that skip with no RPC URL, run them in a CI job of their own with an RPC URL from a secret, and keep a public endpoint under its rate limit.
---

# Run in CI

A test of `@fhevm/forge` runs on one of two stacks:

- An **in-memory test** runs on the cleartext stack that the library deploys in the test EVM. The test needs no
  network: Forge alone runs the test.
- A **fork test** forks a chain, as Sepolia, with `fhevm.createSelectFork`, and runs on the FHEVM contracts of that
  chain. While the test runs, Forge fetches the state of the chain from an RPC endpoint.

[Local and forked stacks](../concepts/local-and-forked-stacks.md) explains the two stacks. Only the fork tests need
the network, so a CI runs them apart: the in-memory tests on every push, and the fork tests in a job of their own,
with an RPC URL from a secret.

## Write a fork test that can skip

A fork test forks only when the run allows the fork, and skips otherwise:

<!-- source: test-consumer/esm/test/SepoliaFork.t.sol#sepolia-fork -->

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";

contract SepoliaForkTest is TestFhevm {
    FhevmChain internal sepolia;
    bool internal forked;

    function setUp() public override {
        super.setUp();

        // The fast job of the CI sets SKIP_FORK_TESTS: every fork test skips, with no network call.
        if (vm.envOr("SKIP_FORK_TESTS", false)) return;
        // A run with no RPC URL for Sepolia skips too.
        if (bytes(vm.envOr("SEPOLIA_RPC_URL", string(""))).length == 0) return;

        sepolia = getFhevmChain("testnet", "sepolia");
        fhevm.createSelectFork(sepolia);
        forked = true;
    }

    function test_theForkRunsOnSepolia() public {
        vm.skip(!forked);

        assertEq(block.chainid, sepolia.chainId);
        assertGt(sepolia.acl.code.length, 0, "the ACL of the testnet is deployed on the fork");
    }
}
```

`setUp` forks only when the run gives an RPC URL and does not ask to skip; each test then starts with
`vm.skip(!forked)`. Here, with `SKIP_FORK_TESTS=true` or with no URL for `sepolia`, `setUp` returns before the fork,
`forked` stays false, and `test_theForkRunsOnSepolia` skips.

The test uses two switches, because each one covers a case the other misses:

- `SEPOLIA_RPC_URL` gives the URL of your endpoint. With no value, the test skips instead of forking through the
  built-in RPC URL of the library, a public endpoint that throttles a suite.
- `SKIP_FORK_TESTS` is a variable of your project, not of the library: choose any name. The variable turns the fork
  tests off even when the run has a URL, as in the fast job of a CI.

> [!WARNING]
> Call `getFhevmChain` after the checks. When `foundry.toml` declares `sepolia = "${SEPOLIA_RPC_URL}"` and the
> variable is unset, `getFhevmChain("testnet", "sepolia")` reverts with an `RPC ALIAS DECLARED BUT UNREADABLE`
> message.

The tests of this repository follow the same steps, in a helper, `test/shared/ForkBlocks.sol`, with the variable
`FHEVM_SKIP_RPC_TESTS`.

## Run the tests in two CI jobs

The workflow below has two jobs:

- **`tests`**, on every push and pull request, with `SKIP_FORK_TESTS=true`: the in-memory tests run, and every
  fork test skips.
- **`fork-tests`**, every night and on demand, with the RPC URL from the repository secret `SEPOLIA_RPC_URL`: every
  test runs.

The workflow is for a project installed with Soldeer, as the [quickstart](../quickstart.md) does: `forge soldeer
install` installs the packages that `foundry.toml` lists. Commit `foundry.toml`, `remappings.txt` and `soldeer.lock`:
`forge soldeer install` installs the versions that `soldeer.lock` records.

```yaml
name: Tests

on:
  push:
  pull_request:
  schedule:
    - cron: '0 3 * * *'
  workflow_dispatch:

jobs:
  tests:
    if: github.event_name == 'push' || github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    env:
      SKIP_FORK_TESTS: 'true'
    steps:
      - uses: actions/checkout@<commit-sha>
        with:
          persist-credentials: 'false'
      - uses: foundry-rs/foundry-toolchain@<commit-sha>
        with:
          version: <foundry-version>
      - run: forge soldeer install
      - run: forge test

  fork-tests:
    if: github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'
    runs-on: ubuntu-latest
    env:
      SEPOLIA_RPC_URL: ${{ secrets.SEPOLIA_RPC_URL }}
    steps:
      - name: Fail when the RPC URL is missing
        run: test -n "$SEPOLIA_RPC_URL" || { echo "::error::Set the repository secret SEPOLIA_RPC_URL"; exit 1; }
      - uses: actions/checkout@<commit-sha>
        with:
          persist-credentials: 'false'
      - uses: foundry-rs/foundry-toolchain@<commit-sha>
        with:
          version: <foundry-version>
      - uses: actions/cache@<commit-sha>
        with:
          path: ~/.foundry/cache/rpc
          key: foundry-rpc-${{ runner.os }}-${{ github.run_id }}
          restore-keys: foundry-rpc-${{ runner.os }}-
      - run: forge soldeer install
      - run: forge test
```

With another [installation method](../installation.md), each job installs the libraries before `forge test` as
follows:

- **forge install:** add `submodules: recursive` to the `with:` of `actions/checkout`, so that the checkout includes
  the packages in `lib/`. Keep `- run: forge soldeer install`: it installs `@fhevm/solidity`.
- **npm:** replace `- run: forge soldeer install` with `- uses: actions/setup-node@<commit-sha>`, then
  `- run: npm ci`. Commit `package.json` and `package-lock.json`: `npm ci` installs the versions that
  `package-lock.json` records.

Replace each `<commit-sha>` with the commit of a release of the action, and set `<foundry-version>` to the version
of Foundry that your project uses locally, so that CI compiles and tests as your machine does.

> [!WARNING]
> A fork job with no RPC URL passes: every fork test skips, and a skipped test is not a failure. The first step of
> `fork-tests` fails the job when the secret is missing or empty, so a misnamed secret cannot turn the nightly run
> green.

## Keep a public endpoint under its rate limit

Forge runs test contracts in parallel, and each fork test sends its own requests to the endpoint. A public endpoint
answers HTTP `429` when a suite sends too many. Try these, in this order:

1. Use your own endpoint, from a secret, as in the workflow above.
2. Run fewer test contracts at once:

   ```sh
   forge test --threads 2
   ```

   `--threads 2` caps the number of test contracts, and so of forks, that run at the same time.

3. Pin the block, as `fhevm.createSelectFork(chain, block)`, only with an archive node: an endpoint that serves the
   state of old blocks. A public endpoint serves the state of recent blocks only. A pinned block then passes on your
   machine, where Forge reads the block from its cache, and fails on a fresh CI runner once the block is too old.

## Cache the fork state between runs

Forge keeps the state that it fetches for a pinned block in `~/.foundry/cache/rpc`. The `actions/cache` step of the
workflow keeps that directory from one run to the next, so a run reads the pinned blocks from the cache. A test that
forks the latest block gets little from the cache: its block changes from run to run.

If you suspect a bad cache, clear the cache of one block, or run once with no cache:

```sh
forge cache clean sepolia --blocks <block>
forge test --no-storage-caching
```

## Learn more

- [Fork a public chain](where-tests-run/fork-a-public-chain.md): `getFhevmChain`, the RPC URL, and the block.
- [Chains and RPC](../reference/chains-and-rpc.md): the order in which the library reads an RPC URL.
- The [API reference](../../reference/).
