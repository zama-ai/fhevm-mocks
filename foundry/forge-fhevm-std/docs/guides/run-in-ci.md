---
title: Run in CI
description: Make fork tests skip without an RPC URL, run them in their own CI job, and stay under a public endpoint's rate limit.
---

# Run in CI

A test of `@fhevm/forge` runs on one of two stacks:

- An **in-memory test** runs on the cleartext stack that the library deploys in the test EVM. It needs no network.
- A **fork test** forks a chain, such as Sepolia, with `fhevm.createSelectFork`, and runs on that chain's FHEVM
  contracts. Forge fetches the chain's state from an RPC endpoint while the test runs.

Only fork tests need the network, so run them apart: in-memory tests on every push, fork tests in their own job with an
RPC URL from a secret. [Local and forked stacks](../concepts/local-and-forked-stacks.md) explains the two stacks.

## Write a fork test that can skip

Fork in `setUp` only when the run allows it, and start each test with `vm.skip(!forked)`:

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

        if (vm.envOr("SKIP_FORK_TESTS", false)) return;
        if (bytes(vm.envOr("SEPOLIA_RPC_URL", string(""))).length == 0) return;

        sepolia = getFhevmChain("testnet", "sepolia");
        fhevm.createSelectFork(sepolia);
        forked = true;
    }

    function test_theForkRunsOnSepolia() public {
        vm.skip(!forked);

        assertEq(block.chainid, sepolia.chainId);
        assertGt(sepolia.acl.code.length, 0, "the testnet's ACL is deployed on the fork");
    }
}
```

Each switch covers a case the other misses:

- `SEPOLIA_RPC_URL` gives your endpoint's URL. With no value, the test skips instead of forking through the library's
  built-in RPC URL, a public endpoint that throttles a suite.
- `SKIP_FORK_TESTS` is your project's variable, not the library's: choose any name. It turns fork tests off even when
  the run has a URL, as in a CI's fast job.

> [!WARNING]
> Call `getFhevmChain` after the checks: with `sepolia = "${SEPOLIA_RPC_URL}"` in `foundry.toml` and the variable unset, it reverts with `RPC ALIAS DECLARED BUT UNREADABLE`.

## Run the tests in two CI jobs

The following workflow has two jobs:

- **`tests`** runs on every push and pull request with `SKIP_FORK_TESTS=true`, so every fork test skips.
- **`fork-tests`** runs every night and on demand with the RPC URL from the repository secret `SEPOLIA_RPC_URL`, so
  every test runs.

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
> A fork job with no RPC URL passes, because skipped tests are not failures. The first step of `fork-tests` fails the job when the secret is missing or empty, so a misnamed secret can't turn the
> run green.

## Keep a public endpoint under its rate limit

Forge runs test contracts in parallel, and each fork test sends its own requests. A public endpoint answers HTTP `429`
when a suite sends too many. Try these, in order:

1. Use your own endpoint, from a secret, as in the workflow above.
2. Run fewer test contracts at once:

   ```sh
   forge test --threads 2
   ```

   This caps the number of test contracts, and so of forks, that run at the same time.

3. Pin the block, with `fhevm.createSelectFork(chain, block)`, only with an archive node, which serves old blocks'
   state. A public endpoint serves recent blocks only: a pinned block passes on your machine, from Forge's cache, and
   fails on a fresh CI runner once the block is too old.

## Cache the fork state between runs

Forge keeps the state that it fetches for a pinned block in `~/.foundry/cache/rpc`. The workflow's `actions/cache` step
keeps that directory between runs. A test that forks the latest block gets little from the cache, because its block
changes at each run.

If you suspect a bad cache, clear the cache of one block, or run once with no cache:

```sh
forge cache clean sepolia --blocks <block>
forge test --no-storage-caching
```

## Learn more

- [Fork a public chain](forking/fork-a-public-chain.md): pick the chain, the RPC URL, and the block.
- [Chains and RPC](../reference/chains-and-rpc.md): the order in which the library reads an RPC URL.
- [API reference](../../reference/)
