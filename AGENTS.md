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

**A comment says why, never what.** The next agent cannot guess the why. Never invent one: if you do not know it, ask.

- First make the code say it: a clearer name or type, an assertion, an error message or a test.
- Comment only what is left: how something outside the repository behaves (with its source and version), or why code that looks wrong is right.
- Name no other file of this repository: describe its role.
- On a function, use JSDoc with `@param`, `@returns` and `@throws`, without the types, or NatSpec in Solidity.
- Correct or delete the comments that your change makes wrong. Leave the others.

### Comments that a human asks for

Always write them, even when the rules above say no: some comments are for humans only. If one seems unnecessary, say so in one sentence.

Put the key sentence in `@remarks` (`@custom:remarks` in Solidity). It tells the next agent that a human wanted it: never delete a `@remarks`, and correct it only if it is wrong.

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
