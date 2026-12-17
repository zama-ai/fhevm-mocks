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
  line that `HEAD` reaches; a previous generation aside (VERSR-04).
- A package of a previous generation (`npm-manifest.json#generations.<family>.previous.path`) is a frozen copy: its
  central version equals its `package.json` version, and `version apply` never writes inside it (VERSR-02).
- A package that is not published has no central version; its `version`: TOPOR-04.

## Look up

The data changes: read it from the CLI, never from memory.

- `./fhevm-npm-cli version list`: the branch release line on the first line, then each published package with its
  central version, its `package.json` version and where it ships. `--check-npmjs`: what npmjs.com holds.
- `./fhevm-npm-cli version list --places`: each derived version, with its file, field, value, writer and sub-rule.
- `./fhevm-npm-cli version releases <key>`: the releases of a package, with each tag's commit and whether `HEAD`
  reaches it. Exit 2 when `<key>`, the manifest key (`./…`), has no central version, in a shallow clone, or without
  `v*` tags.
- `./fhevm-npm-cli reg --list VERS`: the IDs of the versioning definitions and rules, one per line.
- `./fhevm-npm-cli reg <ID>`: one entry. `reg <ID> --section check`: how its rule is checked.

## Where to work

- Change a version only in `versions.json`, then run `./fhevm-npm-cli version apply`. It runs only on a clean tree or
  with that one unstaged edit; `--dry-run` prints the derived writes first, not the doc pages. Never edit a derived
  version by hand.
- `version apply` also rewrites the generated version blocks of the doc pages (NR-103): review them in `git diff`. It
  does not write the Hardhat 2 constants (VERSR-02.5): after it, run `./fhevm-npm-cli sync hh-v2-constants`.
- `version apply` refuses a central version that does not increase against `HEAD`; `--allow-downgrade` lifts only
  that refusal. With the tags fetched, it refuses any central version below a release, whatever the flag (VERSR-04).
- To add a published package: follow VERSR-01, which `reg VERSR-01 --section rule` prints.
- In a previous generation, set the `versions.json` value to the `package.json` version: the one change `version apply`
  accepts there.
- For a VERSR-02 finding, run the command the finding names.

## Verify

- Run `./fhevm-npm-cli check --rule VERSR-<NN> --root .` for 01, 02, 03 and 04. Exit 0: the rule holds. Exit 1: each
  line is a finding, under its sub-rule ID; a part can still be not decided (stderr): run it again after the fix. Exit
  2: not decided.
- VERSR-04, and VERSR-01 for a package at `0.0.0`, read the tags: without git, in a shallow clone or without `v*` tags
  they exit 2.
- No make target and no CI job runs `check --rule VERSR-<NN>`. `make check-pre` runs `version check` (VERSR-01.1 to .3,
  VERSR-02.1 to .4), `check cel` (VERSR-01.4, where `0.0.0` always passes) and `sync hh-v2-constants --check`
  (VERSR-02.5). `publish check <key>`, in the publish workflow, judges VERSR-03.1 on the tarball. VERSR-04 runs only by
  hand.
- These rules do not check what npmjs.com holds: `version list --check-npmjs` asks it.
- A version written by hand in a place VERSR-02 does not list, such as a package's `README.md`, is no derived version:
  no versioning check sees it.
