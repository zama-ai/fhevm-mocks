---
paths:
  - '**/*.{ts,mjs,js,sol,sh,yml}'
  - '**/Makefile'
---

# Comments

There are four kinds of comments. The kind says who a comment is for, and what you may do with it:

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

Then judge the value of the comment: what happens without it?

- **Useless**: the next agent would write the same correct code. The comment repeats the code, says what the called code already says or refuses, or tells the past. Delete it.
- **Vague**: it warns without a reason, such as "Be careful" or "Do not touch". There may be a real trap. Investigate the callers, the tests and the git history, then write the real reason. Delete it only with a proof that the trap is gone: "I found nothing" is not a proof. If you cannot tell, keep it and ask.
- **Crucial**: the next agent would make a wrong change, and nothing would stop it. Keep it, with its reason. A missing crucial comment is a bug, as a useless one is.

A tool is better than a comment. If a comment says "keep in sync" or "must match", propose one source, a check or a test. Delete the comment only when the tool covers everything that it says and runs on every pull request.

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

When you change a function or a type, look at its old comments too. For each one that does not follow these rules, ask two questions, in this order:

1. **What is its kind?**
   - Product: correct it with the rules of its section.
   - Human (`@remarks`) or marker: leave it.
   - It has no clear kind, or it may help a human to understand the code: leave it, and tell the user.
2. **If it is an agent comment, what is its value?** Useless: delete it. Vague: investigate it. Crucial: keep the reason or the outside fact, and shorten the rest.

Leave the comments of the code that you do not change. List the deleted comments in your answer.
