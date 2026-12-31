---
paths:
  - '**/*.{ts,mjs,js,sol,sh,yml}'
  - '**/Makefile'
---

# Comments

There are four kinds of comments:

- **Product**: the documentation of the public API, for users.
- **Human**: requested by a human, for humans.
- **Agent**: written by an agent, for the next agent.
- **Marker**: read by a program, or shows where a block starts.

For the first three:

- Name no other file of this repository: describe its role. Two exceptions:
  - The header of a copied or generated file names its source: the file name or the command, never a path.
  - A comment may name a protocol contract, such as `HCULimit.sol`, only when the fact comes from that contract. Check the fact in the contract first, and give no path.
- Correct or delete the comments that your change makes wrong, except human comments.
- Do not keep code in comments: delete it, git keeps the old version. If it must come back, say why in one sentence. If you did not write it and do not know, ask. Examples in the documentation are not concerned.

## Product comments

They document everything that a user can import from a `pkg/` folder. Users read them in their editor and in the docs. Write them for a user who does not see the code:

- Say what the function does, its parameters, its result, its errors and its limits.
- Use JSDoc with `@param`, `@returns` and `@throws`, without the types, or NatSpec in Solidity.
- Nothing internal: no reason for the implementation, no name of an internal file or function. Put that in the body of the function.

**Exception: the public Solidity files of `@fhevm/forge`**, which are the files of `foundry/forge-fhevm-std/pkg/src/` outside the folders whose name starts with `_`. There, a tool reads the comments to generate the documentation, so they are markers:

- Above each public element, write only its tag, `/// @custom:api <group>.<name>`, and `/// @custom:deprecated <id>` if it is deprecated. No other NatSpec in the file.
- Write the text for the users in `foundry/forge-fhevm-std/reference/<group>/<name>.json`.
- An agent comment is a plain `//` comment.
- Check with `./fhevm-npm-cli sync forge-std-doc --check`.

## Human comments

A human comment exists only because a human asked for it: "I want a human comment here". Never write one on your own.

- Always write it. If it seems unnecessary, say so in one sentence.
- Write it in plain human prose: simple, concise, minimal, with no repetition. With the same meaning, the shorter, the better.
- On a function or a type, use JSDoc. Inside a function, use a block comment that explains the algorithm.
- Mark it with `@remarks`. It belongs to the human: never change or delete it on your own. If your change makes it wrong, say so and propose the new text.

## Agent comments

In internal code, these are the only comments that you write on your own. They give the next agent what it cannot find in the code, so that it does not break what is right:

- **Why** the code is like this, above all when it looks wrong or incomplete. Never invent a reason: if you do not know it, ask.
- **How something outside the repository behaves**, such as the relayer, a chain or a tool, with its source and version.

First try a clearer name or type. Do not repeat the code.

## Markers

They look like comments, but they work like code: changing one can break a build, a check or a generated page. Never delete, move or reword one, unless your task is to change what reads it.

If you are not sure that a comment is a marker, ask the user. Then add it to this list if it is missing. When you add, change or remove a kind of marker, update this list in the same commit.

- **Generated code**: `AUTO-GENERATED`, `DO NOT EDIT`, `<!-- generated: ... -->`.
- **Doc tools and doc tests**: `/// @custom:api types.SignedDecryptionPermit`, `/// @custom:deprecated <id>`, `<!-- source: ... -->`, `<!-- consumer-test: ... -->` and its variants, `@inheritdoc`, `@internal`.
- **Linters and checks**: `eslint-disable`, `eslint-enable`, `solhint-disable`, `forge-lint`, `prettier-ignore`, `shellcheck disable`, `markdown-link-check-disable-next-line`.
- **Compilers and contract tools**: `SPDX-License-Identifier`, `@custom:storage-location`, `@custom:oz-...`, `#__PURE__`, `#!` on the first line.
- **Lines to delete together**: `hh-v2-constants`, for the end of Hardhat 2.
- **Blocks**: the start or the end of a block (`BEGIN`, `END`), or a line that separates two sections.

## Clean up little by little

When you change a function or a type, look at its old comments too. If one does not follow these rules:

- It has `@remarks`, or it is a marker: leave it.
- It holds a why or an outside fact: keep that part, and shorten the rest.
- It helps a human to understand the code, or you are not sure: leave it, and tell the user.
- Otherwise, delete it.

Leave the comments of the code that you do not change. List the deleted comments in your answer.
