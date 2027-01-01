# Rule tools

The tools that enforce the rules of this repository: where they are, what runs them, and how to add to them. It is not a list of rules.

## Tools

"CI" is the workflow [`sdk-cleartext-tests.yml`](.github/workflows/sdk-cleartext-tests.yml), on each pull request to `release/0.14.x`. It runs `make build-ci`, then the tests of [`ALL_TESTS.json`](ALL_TESTS.json).

| Rank | Method                        | Tool here                                                                                                                                                                                                                                                        | Run by                                                                                                                         | Example                                                                                                                                                                 |
| ---- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2    | Design                        | The types and the contracts themselves                                                                                                                                                                                                                           | The compilers                                                                                                                  | [`CleartextHCULimit.sol`](host-contracts-cleartext/v14/pkg/src/cleartext/CleartextHCULimit.sol) inherits the real `HCULimit` contract, so no second algorithm can drift |
| 3    | Generation                    | `make generate` writes the files. `make check-generated` deletes them, generates again and compares                                                                                                                                                              | CI, and `make ci-fast` for the comparison                                                                                      | [`LocalHostAddresses.sol`](foundry/forge-fhevm-std/pkg/src/_host/_internal/LocalHostAddresses.sol)                                                                      |
| 4    | Compiler, linter, formatter   | TypeScript with [`tsconfig.base.json`](tsconfig.base.json), ESLint with [`eslint.base.mjs`](eslint.base.mjs) and our own rules in [`eslint-plugin-fhevm-devex/`](eslint-plugin-fhevm-devex), Prettier, `forge lint`, `forge fmt`, and `zizmor` for the workflows | `make lint` and `make fmt-check`, both in `make build`, in CI. `zizmor` has its own job in CI, which is not the required check | `fhevm-devex/no-dev-package-import`: published code never imports a private package                                                                                     |
| 5    | Test                          | See "Kinds of test" below                                                                                                                                                                                                                                        | `make test`, and the test engine in CI                                                                                         | The consumer tests install a package as a user does, then use it                                                                                                        |
| 6    | Custom check                  | A `check` command of [`fhevm-npm`](fhevm-npm/commands). For Solidity code, [`solidity-rules/`](solidity-rules/rules.ts)                                                                                                                                          | `make check-pre` and `make check-post`, in CI                                                                                  | `./fhevm-npm-cli check workspaces`                                                                                                                                      |
| 7    | Refusal                       | none: [`.claude/settings.json`](.claude/settings.json) has no deny rule                                                                                                                                                                                          |                                                                                                                                |                                                                                                                                                                         |
| 8    | Conditional refusal           | none: the only hooks load two skills when a session starts                                                                                                                                                                                                       |                                                                                                                                |                                                                                                                                                                         |
| 9    | Confirmation                  | none: there is no ask rule                                                                                                                                                                                                                                       |                                                                                                                                |                                                                                                                                                                         |
| 10   | Review                        | [`REVIEW.md`](REVIEW.md), and [`CRITICAL-CODE.md`](fhevm-npm-docs/CRITICAL-CODE.md), which says what a human must read                                                                                                                                           | The reviewer. Nothing in this repository starts a review on its own                                                            | "Does this pull request change the public API?"                                                                                                                         |
| 11a  | One line in `AGENTS.md`       | [`AGENTS.md`](AGENTS.md). [`CLAUDE.md`](CLAUDE.md) only imports it                                                                                                                                                                                               | The agent, in each session                                                                                                     | "Never edit a generated file"                                                                                                                                           |
| 11b  | A small skill                 | [`.claude/skills/`](.claude/skills)                                                                                                                                                                                                                              | Claude Code, when the task matches                                                                                             | [`typescript`](.claude/skills/typescript/SKILL.md)                                                                                                                      |
| 11c  | A rule file for certain paths | [`.claude/rules/`](.claude/rules), with `paths:` at the top of the file                                                                                                                                                                                          | Claude Code, when it reads a matching file                                                                                     | [`comments.md`](.claude/rules/comments.md), for the source files                                                                                                        |

### Kinds of test

| Kind              | Here                                                                           | Example                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Example test      | Forge (`.t.sol`), `node --test` and Vitest (`.test.ts`)                        | [`decrypt.test.ts`](hardhat/v3/plugin/test/decrypt.test.ts)                                                               |
| Property test     | Forge fuzzing only: a test function with parameters. No library for TypeScript | `testFuzz_setClearEuint32IsExactlyTheValue`, in [`ZeroTrick.t.sol`](foundry/forge-fhevm-std/test/fheTest/ZeroTrick.t.sol) |
| Differential test | none                                                                           |                                                                                                                           |
| End-to-end test   | The Hardhat e2e suites, and the consumer tests                                 | [`hardhat/v3/e2e/test/`](hardhat/v3/e2e/test)                                                                             |
| Mutation testing  | none                                                                           |                                                                                                                           |

If you propose a kind that is "none" here, count its setup in the effort.

## How to add one

### A lint rule for TypeScript

Write it in [`eslint-plugin-fhevm-devex/`](eslint-plugin-fhevm-devex), with a test. `no-dev-package-import` and `no-undeclared-import`, in [`index.mjs`](eslint-plugin-fhevm-devex/index.mjs), are good models. Then turn it on, in one of two places:

- **It concerns published code only, or needs type information:** add it to the `rules` of `index.mjs`, then turn it on in [`eslint.base.mjs`](eslint.base.mjs). Without the second step, it does nothing.
- **It reads only the syntax, and applies to all hand-written TypeScript:** add it to `styleRules`, in [`style-rules.mjs`](eslint-plugin-fhevm-devex/style-rules.mjs). It becomes an error everywhere at once, so count the existing violations first.

`make lint-style` runs the tests of our rules, then the style rules.

### A Solidity rule

If a rule of [`solidity-rules/`](solidity-rules/rules.ts) fits, add a check to the `solidity-rules.config.ts` of the package. If none fits, first write a general rule there, with a test: that folder is copied to other repositories, so it names nothing of this one. A rule on the comments goes in [`comment-lint/`](comment-lint/index.mjs) instead, which is copied in the same way.

A check sees the sources of one Foundry profile only. If the package has sources in another profile, such as `pkg/forge/src/` in `host-contracts-cleartext`, add a second check with its `profile`.

Run it with `make check-solidity-rules`: it finds the new config by itself. If you changed a rule or its test, also run `make lint-style`.

### A custom check

First try to extend an existing check. For a new one, `check lint-policy` is a small model:

1. Write the logic in [`fhevm-npm/base/checks/`](fhevm-npm/base/checks), the command in [`fhevm-npm/commands/`](fhevm-npm/commands), and a test in [`fhevm-npm/test/`](fhevm-npm/test).
2. Declare the command in [`cli-options.ts`](fhevm-npm/cli-options.ts) and [`fhevm-npm.ts`](fhevm-npm/fhevm-npm.ts).
3. Add a short entry to a rule book of [`rules/`](rules/README.md), and its ID to [`enforced-rules.ts`](fhevm-npm/enforced-rules.ts). Without them, the command fails: a check that no rule names is refused. This also applies to a command run with `--check`.
4. Call it from the [`Makefile`](Makefile): in `check-npm-cli-pre-build`, or in `check-npm-cli-post-build` if it reads compiled files. Without this step, CI never runs it.

### A test

1. Put the file beside the tests of its package. See "Limits and traps": some files are never run.
2. Add an entry to [`ALL_TESTS.json`](ALL_TESTS.json) only for a new suite, or for a test that needs another chain or another command. [`TESTS.md`](fhevm-npm-docs/TESTS.md) explains the fields.
3. Check that it really runs: make it fail on purpose, and run the suite.

### A generated file

Call its generator from the `generate` script of its package, and delete the file in the `clean:generated` script. If you forget the second, `make check-generated` does not prove that the generator can create the file.

### A comment beside the code

Follow [`comments.md`](.claude/rules/comments.md), the general rules, and [`comments-fhevm-mocks.md`](.claude/rules/comments-fhevm-mocks.md), what is specific to this repository. They say if a comment is needed.

If the reason is in other code, the comment can hold a link that `make lint-style` checks: see [`FARAWAY-COMMENTS.md`](FARAWAY-COMMENTS.md). The names of the tags are at the top of [`style-config.mjs`](eslint-plugin-fhevm-devex/style-config.mjs).

## Limits and traps

**Tests that look fine and do not run**

- A bare `forge test` passes when it finds no test. Use [`forge-test.sh`](scripts/forge-test.sh), which fails.
- The [Vitest configuration](host-contracts-cleartext/v14/test/ts/vitest.config.ts) of `host-contracts-cleartext` names each test file. A new file that is not in its `include` list never runs.
- Nothing runs [`foundry/forge-fhevm-std/internal/test/`](foundry/forge-fhevm-std/internal/test): its script, `npm run test:internal`, is called by no `make` target, no test of `ALL_TESTS.json` and no workflow.
- The default build skips [`foundry/forge-fhevm-std/test/spec/`](foundry/forge-fhevm-std/test/spec).
- In a pull request from a fork, the tests that need a live chain do not run, and CI still passes: a fork gets no secret.

**Checks that exist and do not run**

- `check generation-parity`, which compares the previous generation with its release branch, is switched off. The `Makefile` says why, and when to switch it back on.
- No `make` target and no workflow calls `check commit-scope`, `check forge-fhevm-std-parity` or `check mirror`. `make check-mirror` only prints a warning.

**What is forbidden**

- No other ESLint plugin: the [`typescript`](.claude/skills/typescript/SKILL.md) skill allows only ESLint and `typescript-eslint`.
- No `solhint`: `check lint-policy` refuses it. For a mistake that `forge lint` does not catch, add a Solidity rule.
- No ID of a rule in published code: `fhevm-devex/no-rule-reference` refuses it in TypeScript.

**What is not linted:** the previous generation, because it is frozen. The style rules also skip `hardhat/v2`, and generated and copied files.

**What GitHub requires**

- On `release/0.14.x`: one approval, and one check, `sdk-cleartext-tests/test (bpr)`. A tool that this check does not run can fail without blocking a merge. That is the case of [`sdk-cleartext-docs.yml`](.github/workflows/sdk-cleartext-docs.yml).
- When a pull request changes only files that the `changes` job ignores, such as `rules/` or `fhevm-npm-docs/`, the required check is skipped, and GitHub accepts that.
- There is no `CODEOWNERS` file, so no file asks for the approval of a given person.
- The rules differ from one branch to another. `main` requires no approval and no check.

**What to never do as a proof:** publish, deploy or send a transaction. Say that it was not tested.

## Words

| Word                            | Meaning                                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Generation**                  | The code for one version of the protocol. `<vN>` is the current one, `<vN-1>` the previous one: see `generations` in [`npm-manifest.json`](npm-manifest.json) |
| **Rotation**                    | The change to the next generation: `<vN>` becomes `<vN-1>`                                                                                                    |
| **Published code**, **payload** | What users install: the `pkg/` folders                                                                                                                        |
| **Consumer test**               | A test that installs a package as a user does, outside the workspace, then uses it                                                                            |
| **Custom check**                | A `check` command of `fhevm-npm`, the internal command line of this repository. Start it with `./fhevm-npm-cli`                                               |
| **Rule book**                   | A folder of `rules/`, with one file for each rule                                                                                                             |
