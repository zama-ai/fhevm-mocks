# Critical code

Not all the code here deserves the same care. A mistake in a test reaches only the people who work here. A mistake in shipped code reaches every user, and a published version stays for ever.

Sort each file you change into a level. When a change touches several levels, or when in doubt, follow the most critical one. `<vN>` is the current generation, and `<vN-1>` the previous one: `generations` in `npm-manifest.json` names them.

## Level 1: shipped code

What users install:

- `host-contracts-cleartext/<vN>/pkg/`
- `foundry/forge-fhevm-std/pkg/`
- `hardhat/v3/plugin/pkg/`

What writes into these folders, even from outside:

- **Values:** `cleartext-config.json`, `fhevm-chains.config.json`
- **Shared source:** `common-vendored/src/`
- **Generators:** `host-contracts-cleartext/<vN>/internal/`, `foundry/forge-fhevm-std/internal/`, and the `generate-*` and `sync-*` files of `fhevm-npm/base/`
- **Build:** compiler settings (`foundry.toml`, `foundry.base.toml`, `tsconfig*.json`), dependencies and lockfiles

An error is bad, but a silent wrong answer is worse: the tests of a user pass, and their contract is wrong. So take the most care with the code that decides a result:

- `<vN>/pkg/src/cleartext/` computes the values, and checks who may read them. Every product uses it.
- `<vN>/pkg/src/contracts/` holds the copied protocol contracts. Never edit them.
- `<vN>/pkg/ts/` and `<vN>/pkg/forge/src/` deploy and upgrade the stack.
- In `@fhevm/forge` and the Hardhat plugin: encryption, decryption, and the choice of the chain and its addresses.

**What changes for you:**

- **A human reads every hand-written line before the merge.** The review of an agent does not replace it. For a generated file, the human reads its source or its generator.
- Make the smallest change that works. A test must fail without it.
- Run the tests of every product that uses the code, not only of the package you edited.
- Commit it apart from everything else, and say in the pull request which packages change.

## Level 2: code that acts outside the repository

It publishes, or sends transactions. What it does cannot be undone.

- **Publish:** `.github/workflows/sdk-cleartext-publish-*.yml`, `scripts/forge-mirror*.sh`, `scripts/forge-staging-build.sh`, the `publish-*` files of `fhevm-npm/base/`, `npm-manifest.json`, `versions.json`
- **Send transactions:** `host-contracts-cleartext/<vN>/create2-deploy/`, and `foundry/forge-fhevm-std/test/fheTest/deploy.sh`, which is not a test

**What changes for you:** never run it for real to test it. Use its dry run, or `make publish-rehearse`, and say in the pull request what you could not test.

## Level 3: code that protects levels 1 and 2

When it is wrong, nothing fails, and it hides other mistakes.

- the checks and the test engine, in `fhevm-npm/`
- the rules for Solidity code, in `guardrails/solidity-lint/`, and the `solidity-lint.config.mts` of each package
- the rules for comments, in `guardrails/comment-lint/`
- the rules for TypeScript, in `guardrails/typescript-lint/`, and their values, in `eslint-plugin-fhevm-devex/` and `eslint.base.mjs`
- `Makefile`, `ALL_TESTS.json`, and the other workflows of `.github/workflows/`
- the expected values that tests compare with, such as `operators-data/`

**What changes for you:** show that the check or the test still fails when it must. Break the code it protects, run it, then restore the code.

## Level 4: the rest

Tests, `test-consumer/` and `e2e/` projects, internal docs, and code that is not published: `hardhat/v2/` and the Hardhat 3 template. The normal care is enough.

`host-contracts-cleartext/<vN-1>/` has no level: do not change it here.

## Limits

- No check knows these levels. Nothing stops a careless change to level 1.
- A small change is not a safe one: one wrong address in a JSON file reaches every user.
- No command says which packages a change reaches. For a file outside `pkg/`, run `make generate` and `make build`, then look at what changed in the `pkg/` folders. Git ignores a part of the compiled files, so an empty `git status` proves nothing.
