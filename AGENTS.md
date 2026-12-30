# AGENTS.md

Tools to build and test FHEVM contracts without real encryption. Users install what is in these folders:

- `host-contracts-cleartext/<vN>/pkg`
- `foundry/forge-fhevm-std/pkg`
- `hardhat/v3/plugin/pkg`

A silent wrong answer there is worse than an error: a user's tests pass, and their contract is wrong.

## Never

- Never edit `pkg/src/contracts/` in `host-contracts-cleartext/`: it is a copy of the protocol contracts.
- Never edit the previous generation (`generations` in `npm-manifest.json`): the upgrade tests start from it.
- Never edit a generated file. Edit its source, then run `make generate`.
- Never weaken a test, a check or an expected value to make it pass.
- Never publish, deploy or send a transaction unless the user asks.

## Ask first

- Before you change the public API of a published package.
- Before you work on `hardhat/v2`: it is discontinued.
- Before you write a new feature or change a behaviour, if you do not know why it is needed. Ask one question, and wait for the answer.

## Work

- Before you change code, read [CRITICAL-CODE.md](fhevm-npm-docs/CRITICAL-CODE.md): it says which code a human must review.
- Branch from `release/<N>.x`, never from `main`: it holds an older, unrelated codebase.
- Build only what was asked for: no speculative flag, option or layer.
- This repository is public: no private link, internal discussion or credential.

## Comments

There are four kinds of comments:

- **Product**: the documentation of the public API, for users.
- **Human**: requested by a human, for humans.
- **Agent**: written by an agent, for the next agent.
- **Marker**: read by a program, or shows where a block starts.

For the first three:

- Name no other file of this repository: describe its role.
- Correct or delete the comments that your change makes wrong, except human comments.

### Product comments

They document everything that a user can import from a `pkg/` folder. Users read them in their editor and in the docs. Write them for a user who does not see the code:

- Say what the function does, its parameters, its result, its errors and its limits.
- Use JSDoc with `@param`, `@returns` and `@throws`, without the types, or NatSpec in Solidity.
- Nothing internal: no reason for the implementation, no name of an internal file or function. Put that in the body of the function.

### Human comments

A human comment exists only because a human asked for it: "I want a human comment here". Never write one on your own.

- Always write it. If it seems unnecessary, say so in one sentence.
- Write it in plain human prose: simple, concise, minimal, with no repetition. With the same meaning, the shorter, the better.
- On a function or a type, use JSDoc. Inside a function, use a block comment that explains the algorithm.
- Mark it with `@remarks`. It belongs to the human: never change or delete it on your own. If your change makes it wrong, say so and propose the new text.

### Agent comments

In internal code, these are the only comments that you write on your own. They give the next agent what it cannot find in the code, so that it does not break what is right:

- **Why** the code is like this, above all when it looks wrong or incomplete. Never invent a reason: if you do not know it, ask.
- **How something outside the repository behaves**, such as the relayer, a chain or a tool, with its source and version.

First try a clearer name or type. Do not repeat the code.

### Markers

They look like comments, but they work like code: changing one can break a build, a check or a generated page. Never delete, move or reword one, unless your task is to change what reads it.

If you are not sure that a comment is a marker, ask the user. Then add it to this list if it is missing. When you add, change or remove a kind of marker, update this list in the same commit.

- **Generated code**: `AUTO-GENERATED`, `DO NOT EDIT`, `<!-- generated: ... -->`.
- **Doc tools and doc tests**: `/// @custom:api types.SignedDecryptionPermit`, `<!-- source: ... -->`, `<!-- consumer-test: ... -->` and its variants, `@inheritdoc`, `@internal`.
- **Linters and checks**: `eslint-disable`, `solhint-disable`, `forge-lint`, `prettier-ignore`, `shellcheck disable`, `markdown-link-check-disable-next-line`.
- **Compilers and contract tools**: `SPDX-License-Identifier`, `@custom:storage-location`, `@custom:oz-...`, `#__PURE__`, `#!` on the first line.
- **Lines to delete together**: `hh-v2-constants`, for the end of Hardhat 2.
- **Blocks**: the start or the end of a block (`BEGIN`, `END`), or a line that separates two sections.

### Clean up little by little

When you change a function or a type, look at its old comments too. If one does not follow these rules:

- It has `@remarks`, or it is a marker: leave it.
- It holds a why or an outside fact: keep that part, and shorten the rest.
- It helps a human to understand the code, or you are not sure: leave it, and tell the user.
- Otherwise, delete it.

Leave the comments of the code that you do not change. List the deleted comments in your answer.

## After a change

When a step fails, go back to step 1 with the smallest test that shows the failure.

1. **Test one file**, from the folder of its package. Never use a bare `forge test`: it passes even when it finds no test.
   - `host-contracts-cleartext/<vN>/`: `../../scripts/forge-test.sh --match-path <file>`
   - `foundry/forge-fhevm-std/`: `./forge-test.sh --match-path <file>`
   - `hardhat/v3/plugin/`: `npm run compile && node --test <file>`
2. **Repair**, these change files: `make fmt`, and `make generate` if you changed a source that is copied or generated elsewhere.
3. **Check**, these change no source file: `make build check`.
4. **Test the package**: `make test-cleartext-v-cur-fast`, `make test-forge-std` or `make test-hh-v3-plugin`.
5. **Before a commit**: `make ci-fast`.

After a pull or a change of branch, run `make install-ci`. Do it too when a symbol of a dependency is missing, before you change the code.

For any other command: `make help`.
