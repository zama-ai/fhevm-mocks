# Rules and definitions

**Start with [fhevm-npm/rules/RULE-BOOKS-PREAMBLE.md](../fhevm-npm/rules/RULE-BOOKS-PREAMBLE.md)** — it explains how to read, follow, and check every rule book in this repository.

Generic and built-in rule books live under `fhevm-npm/rules/`; repo-specific rule books live under `rules/`. `./fhevm-npm-cli reg <ID>` and `./fhevm-npm-cli check --rule <ID> --root . --json` search both automatically.

In an entry, `{param:<name>}` stands for the parameter `<name>` that its `params` field declares, with its type and default: `{param:root}` is the workspace root, the folder a command takes as `--root`: `.` unless you give another.

| Path                                                                   | What it is                                                                                                                                                                              |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [../fhevm-npm/rules/topology/](../fhevm-npm/rules/topology/README.md)                 | Topology: how the workspace is cut into packages. Start here, then `reg <ID>` for `TOPOD-<NN>` and `TOPOR-<NN>`                                                                         |
| [../fhevm-npm/rules/vendoring/](../fhevm-npm/rules/vendoring/README.md)               | Vendoring: the copies a package holds instead of a dependency. Start here, then `reg <ID>` for `VENDD-<NN>` and `VENDR-<NN>`                                                            |
| [../fhevm-npm/rules/distribution/](../fhevm-npm/rules/distribution/README.md)         | Distribution: what leaves the workspace and to which destinations. Start here, then `reg <ID>` for `DISTD-<NN>` and `DISTR-<NN>`                                                        |
| [../fhevm-npm/rules/versioning/](../fhevm-npm/rules/versioning/README.md)             | Versioning: how each published package gets its version. Start here, then `reg <ID>` for `VERSD-<NN>` and `VERSR-<NN>`                                                                  |
| [../fhevm-npm/rules/package-json/](../fhevm-npm/rules/package-json/README.md)         | Package.json fields: paths, module types, required/excluded fields, key order, and `@types/node`. Start here, then `reg <ID>` for `PKGFD-<NN>` and `PKGFR-<NN>`                         |
| [../fhevm-npm/rules/lockfiles/](../fhevm-npm/rules/lockfiles/README.md)               | Lockfiles: committed `package-lock.json` files and installed trees. Start here, then `reg <ID>` for `LOCKD-<NN>` and `LOCKR-<NN>`                                                       |
| [../fhevm-npm/rules/generations/](../fhevm-npm/rules/generations/README.md)           | Generations: the live generations of a package family. Start here, then `reg <ID>` for `GENED-<NN>` and `GENER-<NN>`                                                                    |
| [../fhevm-npm/rules/live-chains/](../fhevm-npm/rules/live-chains/README.md)           | Live chains: deployed addresses, FHETest blocks, and live host versions. Start here, then `reg <ID>` for `LIVED-<NN>` and `LIVER-<NN>`                                                  |
| [deployments/](deployments/README.md)                                                 | Deployments (repo-specific): archived on-chain deploy, upgrade, hotfix, and attempt records. Start here, then `reg <ID>` for `DEPLD-<NN>` and `DEPLR-<NN>`                              |
| [../fhevm-npm/rules/payload-contents/](../fhevm-npm/rules/payload-contents/README.md) | Payload contents: whitelist, license, README, `exports`, linters, and tarballs. Start here, then `reg <ID>` for `PAYLD-<NN>` and `PAYLR-<NN>`                                           |
| [../fhevm-npm/rules/consumer-tests/](../fhevm-npm/rules/consumer-tests/README.md)     | Consumer tests: registered consumers, isolated installs, name/type resolution, and concurrency. Start here, then `reg <ID>` for `CONSD-<NN>` and `CONSR-<NN>`                           |
| [../fhevm-npm/rules/tooling/](../fhevm-npm/rules/tooling/README.md)                   | Tooling: TypeScript configs, Foundry, package scripts, Prettier, ESLint, forbidden tools, and test ports. Start here, then `reg <ID>` for `TOOLD-<NN>` and `TOOLR-<NN>`                 |
| [../fhevm-npm/rules/deps/](../fhevm-npm/rules/deps/README.md)                         | Dependencies: member links, declared usage, forbidden/pinned specs, root pins, dependency groups, and ordering. Start here, then `reg <ID>` for `DEPSD-<NN>` and `DEPSR-<NN>`           |
| [../fhevm-npm/rules/public-api/](../fhevm-npm/rules/public-api/README.md)             | Public API: site-agnostic API reference declarations, review digests, and runnable test-region examples. Start here, then `reg <ID>` for `PUBAPID-<NN>` and `PUBAPIR-<NN>`              |
| [../fhevm-npm/rules/documentation/](../fhevm-npm/rules/documentation/README.md)       | Docs: docs folders, `SUMMARY.md`, export maps, tested code blocks, generated artifacts, prose standard, and publish gate. Start here, then `reg <ID>` for `DOCSD-<NN>` and `DOCSR-<NN>` |
| [global/definitions/](global/definitions/README.md)                    | The definitions that every book uses, `D-<NN>`                                                                                                                                          |
| [global/rules/](global/rules/README.md)                                | The rules that apply to every package, `R-<NN>`                                                                                                                                         |
| [forge-fhevm-std/rules/](forge-fhevm-std/rules/README.md)              | The rules of the forge-fhevm-std package, `FR-<NN>`                                                                                                                                     |
| [forge-fhevm-std/FORK_AND_LOCAL.md](forge-fhevm-std/FORK_AND_LOCAL.md) | How one API of forge-fhevm-std works on a local stack and on a fork                                                                                                                     |
| [forge-fhevm-std/PUBLIC_API.md](forge-fhevm-std/PUBLIC_API.md)         | Which files of forge-fhevm-std are public, and which are internal                                                                                                                       |
| [fhevm-npm/rules/](fhevm-npm/rules/README.md)                          | The rules of the npm workspace, `NR-<NN>`                                                                                                                                               |
| [fhevm-npm/definitions/](fhevm-npm/definitions/README.md)              | The terms of the npm workspace, `ND-<NN>`                                                                                                                                               |
| [fhevm-npm/WORKSPACE.md](fhevm-npm/WORKSPACE.md)                       | What the npm rules are for, and how generations live side by side                                                                                                                       |
| [qa/rules/](qa/rules/README.md)                                        | The QA rules of every release, before and after the publish, `QAR-<NN>`                                                                                                                 |
| [\_\_issues\_\_/](__issues__/README.md)                                | The open work on the rules and the definitions, `I-<NN>`. An entry lists the issues that affect it in its `issues` field                                                                |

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
