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

## Work

- Before you change code, read [CRITICAL-CODE.md](fhevm-npm-docs/CRITICAL-CODE.md): it says which code a human must review.
- Branch from `release/<N>.x`, never from `main`: it holds an older, unrelated codebase.
- Build only what was asked for: no speculative flag, option or layer.
- Run `make fmt`, then `make ci-fast` before a commit, and `make ci-test-engine` before a push.
- This repository is public: no private link, internal discussion or credential.

## Test one file, from the folder of its package

- `host-contracts-cleartext/<vN>/`: `../../scripts/forge-test.sh --match-path <file>`
- `foundry/forge-fhevm-std/`: `./forge-test.sh --match-path <file>`
- `hardhat/v3/plugin/`: `npm run compile && node --test <file>`

Never use a bare `forge test`: it passes even when it finds no test.
