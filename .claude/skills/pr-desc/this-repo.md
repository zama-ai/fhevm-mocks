# Specific to this repository

This file applies only to PRs of the repository that contains it. Read [SKILL.md](SKILL.md) too: it holds the survey, the sizes, the link rules and the final checks. Where the two differ, this file wins.

## Find the code that a human must review

[CRITICAL-CODE.md](../../../fhevm-npm-docs/CRITICAL-CODE.md) sorts the code by level. Read it, then sort every changed file. **Level 1, the shipped code, must be read by a human before the merge**: the review of an agent does not replace it. It is what a published `pkg/` folder holds, and what writes into it from outside, such as `common-vendored/src/`, `cleartext-config.json`, a generator or a compiler setting. When in doubt, assume that a file is level 1. In this skill, "critical code" means level 1.

The folders `hardhat/v2/plugin/pkg`, `hardhat/v2/fhevm-hardhat-template/pkg` and `hardhat/v3/fhevm-hardhat-template/pkg` are not published today. If the PR changes them, say so instead of announcing a change for users. [AGENTS.md](../../../AGENTS.md) has the current list of products.

## Suggest a cut into two PRs

Do this before you write, when the PR holds both level 1 code and something else. The goal is a small PR that a human reads in full, apart from the rest. **A cut that makes CI fail is rejected: never suggest one before the analysis of step 3.**

1. **Make two groups.**
   - **Human review**: the level 1 files, with what cannot leave them: their generated copies, their tests, their docs, and any file without which they do not build or pass the checks.
   - **The rest**: what has another purpose, such as tooling, CI, internal docs, cleanups, tests of other code.
2. **Choose the merge order.** The first PR holds what the other one needs. If neither needs the other, the human review goes first. The first PR is a state of the code that never existed: it is the one to analyse. The second one, once the first is merged, gives the same files as the uncut PR, so it passes if the uncut PR passes. If the uncut PR fails in CI, repair it before you think about a cut.
3. **Look for what would fail in the first PR**, with the files of the second one absent. Read the diff for each point:
   - **Generated files** (`make check-generated`): a source, its generator and all its copies are in the same PR.
   - **Consistency** (`make check-pre`): a `package.json`, its lockfile, `npm-manifest.json` and `versions.json` agree. A public function and its reference file go together, and so do an error and its page.
   - **Links** (`check md-links`): no Markdown file links to a file that only the second PR adds, or that the first PR deletes.
   - **Build** (`make build`): no import, script, compiler setting, format setting or lint rule is missing. Search for the name of each file, function and script that the second PR adds.
   - **New checks**: a check or lint rule in the first PR does not fail on code that only the second one repairs. If it does, change the order.
   - **Tests**: each entry of `ALL_TESTS.json` has its script and its test files, and each new script has its entry. No test expects a behaviour that only the second PR brings, and no existing test needs an update that is in the second PR.
   - **Rules and deployments**: `rules/` and `deployments/` are compared with the base of the PR. A rule and the check that it names stay together.

   If a point fails, move the file to the other group, or change the order, then do the analysis again. If one still fails, or if you cannot tell, do not suggest the cut: say in one sentence what blocks it.
4. **Do not suggest it either** if the rest is only a few lines, or exists only because of the level 1 change. Say in one sentence why you keep one PR.
5. **Show the user**, before the description: the files and the number of hand-written lines of each PR, the merge order, what the human no longer has to read, and the result of step 3 with what you looked at. Say "should pass CI, by reading", never "passes CI": nothing has run yet.
6. **After the user agrees, prove it before any push.** Build the first PR alone, in a separate worktree, and run these there, in this order, stopping at the first failure: `git status --porcelain` (it must print nothing), `make distclean FORCE=1`, `make install-ci`, `make ci-test-engine`. Then check that both PRs together give exactly the files of the uncut one: `git diff <uncut head> <head of the second PR>` prints nothing. If the first PR fails, tell the user and go back to one PR, or to step 3.

If the second PR needs the first, they are stacked, and **CI does not run on the second one at first**: the workflows start only for a PR that targets `release/<N>.x`, not the branch of another PR. No failure there means nothing. PRs are squash-merged, so after the first merge, rebase the second one on `release/<N>.x`, target that branch and push: CI runs then, and it must pass before the merge. Say so in its description.

The user decides. Do not move a commit, create a branch or open a PR for the cut before they agree. If they refuse, or if the PR is already merged, write one description, with the section below.

This cut separates by level. The one of [massive.md](massive.md) separates by purpose. If both apply, separate by purpose first, then look for this cut in each sub-PR.

## Show it in the description

- **Medium, large or massive PR:** add a section **"Human review required"** just after "In short", with:
  - one sentence: this code is published, and a human must read it before the merge;
  - the complete list of the level 1 files, grouped by product, each with a link, its number of changed lines and what to check. Mark each one **read** (hand-written) or **generated**. Group generated files by folder;
  - the command that shows only this code, with the real commits, run before you write it: `git diff -M <base commit> <head commit> -- <paths>`.
- **Small PR:** no section. The first sentence says that the change is published and needs a human review, and links to the files.
- **No level 1 file:** say it in one sentence in "In short". In a small PR, say nothing.

In the description, write "published code", not "level 1": the reader may not know the levels. Say which product changes: `@fhevm/host-contracts-cleartext` (`host-contracts-cleartext/<vN>/pkg`), `@fhevm/forge` (`foundry/forge-fhevm-std/pkg`), `@fhevm/hardhat-plugin-v3` (`hardhat/v3/plugin/pkg`).

In the other sections:

- Level 1 files come first in "Review order", or in "The core" when there is no "Review order". In a massive PR, a sub-PR that holds one is a "Read".
- Never put a level 1 file under "Skim or skip", even for a small change: `package.json`, `README.md`, a comment in a public file. Trivial changes get one line at the end of "The core".
- A **generated** or copied file is level 1 too, but the human reads its source or its generator instead. Link to that, and say which check compares the two, and with what. Some checks compare only with a digest stored in the repository, which the PR may have changed itself.

**Check before showing it:** every changed file of level 1 is in "Human review required", and no other file is. Compare the list with `git diff -M --name-only "$B" "$H"`.

## Other points

**Base branch.** A PR targets a `release/<N>.x` branch. A few target `main` on purpose, such as a placeholder workflow. Never compare a `release/<N>.x` change with `main`, which holds an older, unrelated codebase.

**Tests in CI.** `ALL_TESTS.json` lists the tests. One with `"ci": false` does not run in the CI of a pull request: say so if the PR relies on it.

**Public repository.** No private link, internal discussion or credential in the description.
