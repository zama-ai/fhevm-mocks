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
- This repository is public: no private link, internal discussion or credential.

## After a change, in this order

When a step fails, go back to step 1 with the smallest test that shows the failure.

1. **Test one file**, from the folder of its package. Never use a bare `forge test`: it passes even when it finds no test.
   - `host-contracts-cleartext/<vN>/`: `../../scripts/forge-test.sh --match-path <file>`
   - `foundry/forge-fhevm-std/`: `./forge-test.sh --match-path <file>`
   - `hardhat/v3/plugin/`: `npm run compile && node --test <file>`
2. `make fmt`: the next steps only check the format, and fail on it.
3. `make generate`, if you changed a source that is copied or generated elsewhere.
4. `make build`: format, lint, compile.
5. `make check`: versions, dependencies, lockfiles, generated docs.
6. The tests of the package: `make test-cleartext-v-cur-fast`, `make test-forge-std` or `make test-hh-v3-plugin`.
7. Before a commit: `make ci-fast`. Before a push: `make ci-test-engine`, about 30 minutes.

After a pull or a change of branch, run `make install-ci`. Do it too when a symbol of a dependency is missing, before you change the code.

For any other command: `make help`.
