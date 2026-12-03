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
| Read a value computed before the fork | [Handle values from before the fork](guides/where-tests-run/handle-values-from-before-the-fork.md) | [Unknown handles on a fork](concepts/unknown-handles-on-a-fork.md) |
| Run the tests in CI | [Run in CI](guides/run-in-ci.md) | [Local and forked stacks](concepts/local-and-forked-stacks.md) |
| Fix a failing test | [Troubleshooting](troubleshooting.md) | [Errors of @fhevm/forge](reference/errors.md), [Errors of the host contracts](reference/host-contract-errors.md) |
| Call a function | The [API reference](../reference/) | The guide that the reference page links |

## Agent retrieval workflow

1. Check the project. The `@fhevm/forge/=` line of `remappings.txt` gives the folder of the installed sources, as
   `node_modules/@fhevm/forge/src/`. The constant `VERSION` in `StdFhevmVersion.sol` of that folder is the installed
   version.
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

These terms name the same thing:

- user decryption, decrypt as a user
- public decryption, `decryptPublic`
- encrypted value, handle

## Report uncertainty

State the version of `@fhevm/forge` that the answer applies to. When the documentation and the installed sources
disagree, follow the sources and say so: a page of a newer version can describe a function that the installed version
does not have.
