---
id: VERSR-02
tag: GAP
group: Versioning
short: Each derived version of a published package (`package.json`, lockfiles, version files, consumer pins, a Hardhat 2 constant) equals its central version.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - VERSI-05
---

## Rule

Terms: TOPOD-04 installation root, TOPOD-06 published package, TOPOD-11 standalone project, VERSD-01 central version,
VERSD-02 derived version.

Scope: each published package with a central version, as `./fhevm-npm-cli version list --root {param:root}` lists
them, and the places below.

**VERSR-02.1** Its `package.json` `version` equals its central version.

**VERSR-02.2** In the lockfile of each installation root, the entry whose lock key resolves to its folder has a
`version`, equal to its central version.

**VERSR-02.3** Each generated version file of the package that exists embeds its central version. A generated version
file is a `generated` element of the package with a `versionPattern` (planned); until `versionPattern` lands, the
generated version files are those `version check` reads (a list in code, VERSI-05); group 1 of the pattern, matched on
the file's text, is the version. An existing file the pattern does not match breaks VERSR-02.3.

**VERSR-02.4** In the lockfile of each isolated consumer (a standalone project that
`./fhevm-npm-cli test-consumer --list` marks `lock: committed`), the lockfile node `node_modules/<name>` has `version`
equal to its central version; when that node is a link, the node its `resolved` path names has it.

**VERSR-02.5** The two spots of `FHEVM_HOST_CONTRACTS_CLEARTEXT_PACKAGE` in
`hardhat/v2/plugin/pkg/src/internal/constants.ts`, the `// <name>@X` comment and the `version` field, hold the central
version of the payload that the plugin's `file:` link resolves to.

To change: edit `versions.json`, then run `./fhevm-npm-cli version apply`; never edit a derived version by hand. When
a generated file no longer matches its pattern, run the generator the finding names; when a consumer lock records no
version, `./fhevm-npm-cli test-consumer-regenerate-package-lock <consumer>`. In a previous generation, set the
package's `versions.json` value to its `package.json` version; `version apply` refuses to change it (planned).

## Check

Script: `./fhevm-npm-cli check --rule VERSR-02 --root {param:root}` (planned), run from the validator's repository.
Each line is one finding, under the sub-rule ID it starts with. Exit 0: VERSR-02 holds. Exit 1: findings. Exit 2: not
decided. Level: TypeScript (lockfiles and file text); the schema for the form of `versionPattern`.

Until it exists: `rules/versioning/checks/VERSR-02.sh {param:root}`, run from the validator's repository. It runs `version check`, `check consumer-lockfiles` and `sync hh-v2-constants --check`, which print the old IDs NR-37, NR-66 and NR-88 and check more than VERSR-02.

Agent:

> For each key of `./fhevm-npm-cli version list --root {param:root}`, report each node of a `package-lock.json` (of an installation root, VERSR-02.2; of an isolated
> consumer, VERSR-02.4) that resolves to the key's folder and has no `version`. Nothing found: "VERSR-02 holds".
