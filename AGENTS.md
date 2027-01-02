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

- Before you work on `hardhat/v2`: it is discontinued.
- Before you write a new feature or change a behaviour, if you do not know why it is needed. Ask one question, and wait for the answer.

## Public API

The public API is everything that a user can import or call from a published package: names, types, signatures, default values and documented errors. Users depend on it, and a published version cannot be taken back. A fix that makes a function do what its documentation says is not an API change.

Never change it while doing something else, such as a bug fix or a refactoring: an addition counts as a change. It changes only in a pull request dedicated to that feature, with its tests and docs, and a maintainer approves the API before the work starts. If your task seems to need an API change, stop and ask.

## Work

- Before you change code, read [CRITICAL-CODE.md](fhevm-npm-docs/CRITICAL-CODE.md): it says which code a human must review.
- Before you change code, you MUST also read [comments.md](.claude/rules/comments.md) and [comments-fhevm-mocks.md](.claude/rules/comments-fhevm-mocks.md), in full: some comments work like code, and they list them.
- While you write or change code, ask at each choice: "do I need a comment here?" Answer with the three questions of `comments.md`. A missing crucial comment is a bug, like wrong code: the next agent will undo what is right.
- Before you add, change or remove a rule, read [RULE-TOOLS.md](RULE-TOOLS.md): it lists the tools that enforce rules here.
- Branch from `release/<N>.x`, never from `main`: it holds an older, unrelated codebase.
- Build only what was asked for: no speculative flag, option or layer.
- This repository is public: no private link, internal discussion or credential.

## After a change

When a step fails, go back to step 1 with the smallest test that shows the failure.

1. **Test one file**, from the folder of its package. Never use a bare `forge test`: it passes even when it finds no test.
   - `host-contracts-cleartext/<vN>/`: `../../scripts/forge-test.sh --match-path <file>`
   - `foundry/forge-fhevm-std/`: `./forge-test.sh --match-path <file>`
   - `hardhat/v3/plugin/`: `npm run compile && node --test <file>`
2. **Read your diff again**, as an agent who knows nothing of this task, and evaluate every comment of the code that you changed. Do it before each commit: a wrong decision about a comment is a bug.
   - **Delete each unnecessary agent comment,** and list it in your answer. Never delete a human comment or a marker.
   - **Add each missing crucial comment,** where that agent would make a wrong change with confidence. Report it to the user, and have another agent evaluate it: is the reason true, and are the three answers of `comments.md` "yes"?
3. **Repair**, these change files: `make fmt`, and `make generate` if you changed a source that is copied or generated elsewhere.
4. **Check**, these change no source file: `make build check`.
5. **Test the package**: `make test-cleartext-v-cur-fast`, `make test-forge-std` or `make test-hh-v3-plugin`.
6. **Before a commit**: `make ci-fast`.

After a pull or a change of branch, run `make install-ci`. Do it too when a symbol of a dependency is missing, before you change the code.

For any other command: `make help`.
