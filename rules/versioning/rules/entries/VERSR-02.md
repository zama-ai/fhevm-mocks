---
id: VERSR-02
tag: HOLD
group: Versioning
short: Each derived version of a published package (`package.json`, lockfiles, version files, consumer pins, a Hardhat 2 constant) equals its central version.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: TOPOD-04 installation root, TOPOD-06 published package, TOPOD-11 standalone project, VERSD-01 central version,
VERSD-02 derived version.

Scope: each published package with a central version, as `./fhevm-npm-cli version list --root {param:root}` lists
them, and the places below. Each place holds its central version byte for byte.

**VERSR-02.1** Its `package.json` `version` equals its central version.

**VERSR-02.2** Each entry, in the lockfile of an installation root, whose lock key resolves to its folder has a
`version`, equal to its central version. A lockfile with no such entry breaks nothing here.

**VERSR-02.3** Each generated version file of the package that exists embeds its central version. A generated version
file is a `generated` element of the package with a `versionPattern`
(`npm-manifest.json#packages.<key>.generated[].versionPattern`); group 1 of the pattern, matched on the file's text, is
the version. An existing file the pattern does not match breaks VERSR-02.3.

**VERSR-02.4** In the lockfile of each isolated consumer (a standalone project that
`./fhevm-npm-cli test-consumer --list` marks `lock: committed`), a node `node_modules/<name>` that resolves to its
folder has `version` equal to its central version; when that node is a link, the node its `resolved` path names has it.

**VERSR-02.5** The two spots of `FHEVM_HOST_CONTRACTS_CLEARTEXT_PACKAGE` in
`hardhat/v2/plugin/pkg/src/internal/constants.ts`, the `// <name>@X` comment and the `version` field, hold the central
version of the published package that the `file:` link of the plugin's dependency `@fhevm/host-contracts-cleartext`
resolves to.

**VERSR-02.6** A derived version is written only by a `./fhevm-npm-cli` command: never by hand, never with
`npm version`.

Not VERSR-02: a missing lockfile, NR-64; a missing generated file, TOPOR-01.5; which package a consumer lock resolves
to, NR-66; the `version` of a tarball, NR-63; a doc page's generated block, NR-103; a version written by hand, in a
test, a README or a changelog: no rule.
