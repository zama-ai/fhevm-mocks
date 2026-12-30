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

**A comment says why. It names no other file of this repository**: describe its role instead, because a name goes stale when the file moves.

The why matters as much as the code: the next agent cannot guess it. Never invent one: if you do not know it, ask.

Before you write one, make the code say it: a clearer name or type, then an assertion or an error message, then a test.

Write a comment only for what the code still cannot say:

- How something outside the repository behaves, such as the relayer, a chain or a tool. Give the source, with its version or commit.
- Why the code is like this, when it looks wrong or incomplete: the obvious solution fails, or something is missing on purpose.

Do not write what the code already says, what changed (git knows it), or "keep in sync with X": import it, generate it or test it.

These rules do not limit the doc comments of a public API, which users read, or the comments that a tool reads.

When the user asks for a comment, write it, and put its key sentence in `@remarks` (`@custom:remarks` in Solidity). If it seems unnecessary, say so in one sentence.
Never delete a `@remarks` unless it is wrong: then correct it.
For a function, always write it as JSDoc (`/** ... */`), as the API docs of Node.js or TypeScript do: a summary, then `@param` for each parameter, `@returns`, and `@throws` if it can fail. Do not repeat the types. In Solidity, use NatSpec: `@notice`, `@dev`, `@param`, `@return`.
Leave the comments of code that you do not change. When you change code, correct or delete the comments that it makes wrong.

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
