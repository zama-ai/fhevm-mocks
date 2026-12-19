# Versioning

Versioning is how each published package gets its version: one file, `versions.json`, holds it, and the places
VERSR-02 lists copy it. Read this page before you change a version or add a published package. Each ID below is one
entry: `./fhevm-npm-cli reg <ID>` prints it.

## The model

- **Central version** (VERSD-01): the value of `versions.json#packages.<key>` for a published package, the one
  authority for its version. Each published package has one, canonical SemVer, in the order of the manifest's
  `packages` (VERSR-01).
- **Branch release line** (VERSD-05): the `X.Y` of the current generation; its release branch is `release/X.Y.x`. A
  central version starts with its generation's line, else with the branch release line; `0.0.0` is allowed for a
  package with no release (VERSR-01.4).
- **Derived version** (VERSD-02): a value at one of the places VERSR-02 lists: `package.json`, lockfiles, generated
  version files, consumer lockfiles, a Hardhat 2 constant. Each equals its central version (VERSR-02).
- **Rendered range** (VERSD-03): what a `file:` link to another published package becomes in a rendered `package.json`:
  `~V`, or `V` for a prerelease. The range follows the package the link resolves to (VERSR-03).
- **Release** (VERSD-04): a version `X.Y.Z` whose tag `vX.Y.Z` exists, with the package's `package.json` at `X.Y.Z`
  there, whatever npm or any destination received. A central version is never below the highest release on its `X.Y`
  line that `HEAD` reaches; a previous generation aside (VERSR-04). Only VERSD-04 makes a release: a Git mirror of a
  `0.0.0` package, a prerelease tag and `npm.release` (DISTD-04) do not.
- A package of a previous generation (`npm-manifest.json#generations.<family>.previous.path`) is a frozen copy: its
  central version equals its `package.json` version, and `version apply` never writes inside it (VERSR-02).
- A package that is not published has no central version. The `version` of a `dev`, `shared-helper` or
  `internal-consumer` package follows TOPOR-04; no rule sets the others (`standalone`, `workspace-root`).

## How-tos

- **Change a version** (VERSH-01): when a published package needs a new version, change its central version and every
  derived version with it.
- **Restore the derived versions** (VERSH-02): when `versions.json` holds the right version and a derived version
  differs from it, write the derived versions from it again.
- **Regenerate a version file** (VERSH-03): when a generated version file does not embed its central version, write it
  again with its generator.
- **Regenerate a consumer lockfile** (VERSH-04): when the lockfile of an isolated consumer records another version of a
  published package, rebuild that lockfile.
- **Order the keys of versions.json** (VERSH-05): when the keys of `versions.json#packages` are not in the order of the
  manifest, put them in that order.
- **Align a previous-generation version** (VERSH-06): when a package of a previous generation has a central version that
  differs from its `package.json` version, set the central version to it.

## Look up

The data changes: read it from the CLI, never from memory.

- `./fhevm-npm-cli version list`: the branch release line on the first line, then each published package with its
  central version, its `package.json` version and where it ships. `--check-npmjs`: what npmjs.com holds.
- `./fhevm-npm-cli version list --places`: each derived version, with its file, field, value, writer and sub-rule.
- `./fhevm-npm-cli version releases <key>`: the releases of a package, with each tag's commit and whether `HEAD`
  reaches it. Exit 2 when `<key>`, the manifest key (`./…`), has no central version, in a shallow clone, or without
  `v*` tags.
- `./fhevm-npm-cli reg --list VERS`: the IDs of the versioning definitions and rules, one per line.
- `./fhevm-npm-cli reg <ID>`: one entry.

## Where to work

- After a version change, the old version can remain where it is written by hand: a Forge test, a package's
  `README.md`, the changelogs. These are not derived versions: no check and no command sees them yet.

## Verify

- VERSR-04, and VERSR-01 for a package at `0.0.0`, read the tags: without git, in a shallow clone or without `v*`
  tags they exit 2, VERSR-04 naming the command that fetches them.
- No make target and no CI job runs `check --rule VERSR-<NN>`. `make check-pre` runs `version check` (VERSR-01.1 to .3,
  VERSR-02.1 to .4), `check cel` (VERSR-01.4, where `0.0.0` always passes) and `sync hh-v2-constants --check`
  (VERSR-02.5). `check --rule VERSR-03 --pack` judges VERSR-03.1 on the tarballs, and
  `publish check` does in the publish workflow. VERSR-04 runs only by hand.
- These rules do not check what npmjs.com holds: `version list --check-npmjs` asks it.
