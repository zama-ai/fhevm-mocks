# Rules and definitions

This folder holds the rule books and the definitions of the repository. Each book is a registry folder: a `README.md` index, one file per entry in `entries/`, and generated pages in `groups/`.

| Path                                                                   | What it is                                                                                                               |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| [global/definitions/](global/definitions/README.md)                    | The definitions that every book uses, `D-<NN>`                                                                           |
| [global/rules/](global/rules/README.md)                                | The rules that apply to every package, `R-<NN>`                                                                          |
| [forge-fhevm-std/rules/](forge-fhevm-std/rules/README.md)              | The rules of the forge-fhevm-std package, `FR-<NN>`                                                                      |
| [forge-fhevm-std/FORK_AND_LOCAL.md](forge-fhevm-std/FORK_AND_LOCAL.md) | How one API of forge-fhevm-std works on a local stack and on a fork                                                      |
| [forge-fhevm-std/PUBLIC_API.md](forge-fhevm-std/PUBLIC_API.md)         | Which files of forge-fhevm-std are public, and which are internal                                                        |
| [fhevm-npm/rules/](fhevm-npm/rules/README.md)                          | The rules of the npm workspace, `NR-<NN>`                                                                                |
| [fhevm-npm/definitions/](fhevm-npm/definitions/README.md)              | The terms of the npm workspace, `ND-<NN>`                                                                                |
| [fhevm-npm/WORKSPACE.md](fhevm-npm/WORKSPACE.md)                       | What the npm rules are for, and how generations live side by side                                                        |
| [qa/rules/](qa/rules/README.md)                                        | The QA rules of every release, before and after the publish, `QAR-<NN>`                                                  |
| [\_\_issues\_\_/](__issues__/README.md)                                | The open work on the rules and the definitions, `I-<NN>`. An entry lists the issues that affect it in its `issues` field |

## Change a rule or a definition

A change to a rule or a definition is critical. [global/README.md](global/README.md) says how to review one.

The skills `reg`, `reg-rules`, `reg-definitions`, and `reg-issues`, in `.claude/skills/` of the repository that holds this folder, give the format of every entry and the steps to add, change, and retire one. Edit the entry files, then run the script from the root of that repository:

```sh
node .claude/skills/reg/generate-index.mjs --check rules/global/definitions
node .claude/skills/reg/generate-index.mjs --check rules/global/rules
node .claude/skills/reg/generate-index.mjs --check rules/forge-fhevm-std/rules
node .claude/skills/reg/generate-index.mjs --check rules/fhevm-npm/rules
node .claude/skills/reg/generate-index.mjs --check rules/fhevm-npm/definitions
node .claude/skills/reg/generate-index.mjs --check rules/qa/rules
node .claude/skills/reg/generate-index.mjs --check rules/__issues__
```

`make check-rules` runs the same check on every registry folder, and `make check-pre` runs it first.

## Auditing these rules

What an auditor needs to know before judging a rule of this folder. The commands run from the root of the repository.

- **Layout.** A rule is stated in one file, `<book>/rules/entries/<ID>.md`. The front matter holds its status: `tag`, `check`, `checked-by`, `evidence` and `issues`. The index of the book explains the tags. The pages in `groups/` and the index itself are generated from the entries, so they are copies, not duplicates.
- **Do not open.** Nothing: this folder holds no verdicts. The `evidence` of a rule and the entries of `__issues__/` are earlier claims. Test them.
- **Relations.** The four books are separate sets that apply together: `global`, `fhevm-npm`, `forge-fhevm-std` and `qa`. A term in a rule can be defined in `global/definitions/` or in `fhevm-npm/definitions/`. NR-27 and R-04 state the same rule.
- **Where the checks are.** `fhevm-npm/enforced-rules.ts` maps each command to its rules, and `./fhevm-npm-cli <command> --rule-id <ID>` asks the same question: it proves that the command names the rule, not that it tests all of it. Ask with the options of the `checked-by`: `sync vendored --check` answers yes for NR-42a, and `sync vendored` alone answers no. The checks are in `fhevm-npm/base/checks/`, and their tests in `fhevm-npm/test/`. The loader of `npm-manifest.json` (`fhevm-npm/manifest.ts`, with `fhevm-npm/schemas/`) also refuses some mistakes, without naming a rule.
- **Which gates run them.** `make check-pre` needs no build, and `make check-post` needs a built tree. `make build-ci` runs both, with `make check-generated` before them and `make check-vendored-origin` between them. `sdk-cleartext-tests.yml` runs it on the pull requests to the release branch, unless its `changes` job finds that only excluded paths changed. A few checks have a workflow of their own, such as `sdk-cleartext-docs.yml`. Read the recipes in the `Makefile`: a line can be commented out, as `check generation-parity` is.
- **Commands that write.** Never run these in a checkout: `make generate`, any `sync` without `--check`, `bump`, `update`, `scaffold`, `version` commands that change `versions.json`, and any option that fixes or sorts. Never run a publish workflow or a mirror script, even in a copy.
- **Commands that reach further than they look.** `check md-links` makes web requests without `--offline`. `sync vendored` and `sync vendored --digest` download the pinned sources; `sync vendored --check` does not. `sync forge-std-doc --check` and `sync error-pages --check` start a `forge` compile. `make check-rules-links` executes whatever a `checked-by` names.
- **Results that mislead.** An unknown command with `--help` exits 0 and prints the help of its parent. `check package-json-paths` and `check tsconfig-paths` fail on a tree that is not built. `check md-links` passes with a warning when `mlc` is not installed. `check generation-parity` compares nothing in a copy without git history.
