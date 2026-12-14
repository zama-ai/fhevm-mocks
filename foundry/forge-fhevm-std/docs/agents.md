---
title: Documentation for agents
description: Retrieve the documentation of @fhevm/forge from an AI agent or another automated tool, as page Markdown, the llms.txt index, or the MCP server.
---

# Documentation for agents

This page is for an AI agent, or any automated tool, that writes or fixes tests with `@fhevm/forge`. The
documentation of `@fhevm/forge` is part of the Zama Protocol documentation, at `docs.zama.org`. The site serves each
page as HTML and as Markdown, lists every page in two text files, and answers searches through an MCP server.

## When to use @fhevm/forge

`@fhevm/forge` tests FHEVM contracts with `forge test`:

- A test encrypts the inputs of a confidential contract, calls the contract, and decrypts the results, on a cleartext
  FHEVM stack that the library deploys in the test EVM.
- A fork test runs the same steps on a fork of a chain that runs FHEVM, as Sepolia.

A test never sends a transaction to a chain. A fork test reads the state of the chain from an RPC endpoint, and runs
every call in the test EVM. Deploying a contract and decrypting a value of a real network are outside
`@fhevm/forge`: the Solidity guides and the Zama SDK of the same site cover them.

A passing test proves the logic of the contract and the permissions that the contract grants. A passing test proves
nothing about how well a value is hidden: [The cleartext stack](concepts/cleartext-stack.md) says why.

## Retrieval interfaces

| Interface | URL | Use it for |
| --- | --- | --- |
| Page Markdown | The URL of a page, plus `.md` | Reading one page, without the navigation of the site |
| Compact index | `https://docs.zama.org/protocol/llms.txt` | Finding a page: one line per page, with its title, its `.md` URL and a description |
| Full text | `https://docs.zama.org/protocol/llms-full.txt` | Indexing every page offline. The file is large and comes in parts; each part gives the URL of the next |
| MCP server | `https://docs.zama.org/protocol/~gitbook/mcp` | Searching and reading the pages from an agent that supports MCP |
| HTML | The URL of a page | Linking a page in an answer to a person |

The interfaces cover the whole Zama Protocol documentation. The pages of `@fhevm/forge` are in the Solidity guides,
under Foundry.

The index also lists older versions of the Solidity guides, as `v0.11` and `v0.12`. Their Foundry pages document
`forge-fhevm`, an earlier library with another API. For `@fhevm/forge`, read only the pages whose code imports
`@fhevm/forge/`.

## Route by task

| Task | Start here | Follow with |
| --- | --- | --- |
| Install `@fhevm/forge` | [Installation](installation.md) | [Quickstart](quickstart.md) |
| Write a first test | [Quickstart](quickstart.md) | [Tutorial](tutorial/index.md) |
| Encrypt the inputs of a call | [Encrypt inputs](guides/testing/encrypt-inputs.md) | [Handles, inputs and the ACL](concepts/handles-inputs-and-the-acl.md) |
| Decrypt a value for a user | [Decrypt as a user](guides/testing/decrypt-as-a-user.md) | [Handles, inputs and the ACL](concepts/handles-inputs-and-the-acl.md) |
| Decrypt a public value | [Decrypt a public value](guides/testing/decrypt-publicly.md) | [Public decryption](tutorial/public-decryption.md) |
| Expect a revert | [Test permissions and reverts](guides/testing/test-permissions-and-reverts.md) | [SDK functions and cheatcodes](concepts/sdk-functions-and-cheatcodes.md) |
| Read a value without permission | [Read values without permission](guides/testing/read-values-without-permission.md) | [Handles, inputs and the ACL](concepts/handles-inputs-and-the-acl.md) |
| Measure HCU | [Measure HCU](guides/testing/measure-hcu.md) | |
| Fork a public chain | [Fork a public chain](guides/where-tests-run/fork-a-public-chain.md) | [Chains and RPC](reference/chains-and-rpc.md) |
| Fork a chain that the table does not list | [Fork a chain that the table does not list](guides/where-tests-run/fork-a-public-chain.md#fork-a-chain-that-the-table-does-not-list) | [Chains and RPC](reference/chains-and-rpc.md) |
| A constructor reverts with `ZamaProtocolUnsupported()` on a fork | [See why a production contract reverts](guides/where-tests-run/test-on-a-chain-without-fhevm.md#see-why-a-production-contract-reverts) | [Give a contract its FHEVM stack](guides/where-tests-run/give-a-contract-its-fhevm-stack.md) |
| Read a value computed before the fork | [Handle values from before the fork](guides/where-tests-run/handle-values-from-before-the-fork.md) | [Unknown handles on a fork](concepts/unknown-handles-on-a-fork.md) |
| Run the tests in CI | [Run in CI](guides/run-in-ci.md) | [Local and forked stacks](concepts/local-and-forked-stacks.md) |
| Upgrade `@fhevm/forge` | [Upgrade @fhevm/forge](#upgrade-fhevmforge) | [Changelog](changelog.md) |
| Fix a failing test | [Troubleshooting](troubleshooting.md) | [Errors of @fhevm/forge](reference/errors.md), [Errors of the host contracts](reference/host-contract-errors.md) |
| Call a function | The [API reference](../reference/) | The guide that the reference page links |

## Upgrade @fhevm/forge

An upgrade is done when the test suite passes on the new version with the same results as on the old one. Follow
these steps in order.

1. Run the test suite on the installed version first, and record the failing tests. A test that fails before the
   upgrade is not a failure of the upgrade.
2. Change the version of the dependency, with the method that installed it (see
   [Installation](installation.md#updating)):
   - forge install: `forge install zama-ai/fhevm-forge@v<version>`. The command moves `lib/fhevm-forge` to the tag
     and records the tag in `foundry.lock`.
   - Soldeer: `forge soldeer uninstall @fhevm-forge`, then `forge soldeer install @fhevm-forge~<version>`. The
     uninstall first keeps one version only under `dependencies/`: two versions would give Forge two `@fhevm/forge/`
     remappings.
   - npm: `npm install @fhevm/forge@<version>`.
   - Check the installed version: run `forge remappings`, find the `@fhevm/forge/=` line, and read the constant
     `VERSION` of `StdFhevmVersion.sol` in the folder that the line names.
3. Read the changelog, from the section after the installed version up to the section of the new version. Each
   section lists the changes that break a test, with the code before and after.
4. Run `forge build`. For each compiler error on an import of `@fhevm/forge/`, find the file in the changelog and
   apply the "after" code. An import of a file that moved gives `Error (6275): Source "…" not found`.
5. Search the tests for imports of `@fhevm/forge/_host/` and `@fhevm/forge/_private/`. These folders are not
   supported. Replace each import with the public file that the changelog names. When the changelog names none,
   keep the import and report the import as unsupported.
6. Run the test suite, the fork tests included. Compare the failures with step 1. For each new failure, read
   "What a fork prepares" in the changelog section of the new version before you change the test.
7. Report: the version before and after, each file changed and why, each new failure and its cause, and each import
   of `_host/` or `_private/` that remains.

## Agent retrieval workflow

1. Check the project. Run `forge remappings`: its `@fhevm/forge/=` line gives the folder of the installed sources,
   as `lib/fhevm-forge/src/` (forge install), `dependencies/@fhevm-forge-<version>/src/` (Soldeer) or
   `node_modules/@fhevm/forge/src/` (npm). Read `forge remappings`, not `remappings.txt`: forge install and Soldeer
   remap `@fhevm/forge/` from the `foundry.toml` of the package, with no line in `remappings.txt`. The constant
   `VERSION` in `StdFhevmVersion.sol` of that folder is the installed version.
2. Find the page: search `llms.txt`, or search through the MCP server.
3. Read the guide of the task as Markdown.
4. Read the reference page of each function before the test calls the function. A flag of the page, as `sdk-call`,
   changes how a test calls the function or expects its revert.
5. When the documentation and the code disagree, read the installed sources. Every file is public except the files
   of the folders `_host/` and `_private/`, which a test never imports.
6. Link the HTML pages in the final answer.

## Search terms that map well

- `encrypt input proof`
- `decrypt as a user`
- `decryptPublicWithSignatures`
- `fhevm.createSelectFork sepolia`
- `FORK DRIFT`
- `UNSUPPORTED PROTOCOL VERSION`
- `unknown handle fork policy`
- `expectRevert sdk-call`
- `ZamaProtocolUnsupported`

These terms name the same thing:

- user decryption, decrypt as a user
- public decryption, `decryptPublic`
- encrypted value, handle

## Report uncertainty

State the version of `@fhevm/forge` that the answer applies to. When the documentation and the installed sources
disagree, follow the sources and say so: a page of a newer version can describe a function that the installed version
does not have.
