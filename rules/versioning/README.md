# Versioning

Versioning is how each published package gets its version: one file, `versions.json`, holds it, and every other place
that names it is derived from that file. Read this page before you change a version or add a published package. Each
ID below is one entry: `./fhevm-npm-cli reg <ID>` prints it.

## The model

- **Central version** (VERSD-01): the value of `versions.json#packages.<key>` for a published package, the one
  authority for its version. Each published package has one, canonical SemVer, in the order of the manifest's
  `packages` (VERSR-01).
- **Branch release line** (VERSD-05): the `X.Y` of the current generation; its release branch is `release/X.Y.x`. A
  central version starts with its generation's line, else with the branch release line; `0.0.0` is allowed for a
  package with no release (VERSR-01.4).
- **Derived version** (VERSD-02): a copy of a central version in another file: `package.json`, lockfiles, generated
  version files, consumer lockfiles, a Hardhat 2 constant. Each equals its central version (VERSR-02).
- **Rendered range** (VERSD-03): what a `file:` link to another payload becomes in the `package.json` that npm
  publishes: `~V`, or `V` for a prerelease. The range follows the payload the link resolves to (VERSR-03).
- **Release** (VERSD-04): a tag `vX.Y.Z` at which the package's `package.json` says `X.Y.Z`. A central version is never
  below the highest release on its `X.Y` line (VERSR-04).
- A package of a previous generation (`generations.<family>.previous.path`) is a frozen copy: its central version
  equals its `package.json` version, and nothing rewrites it (VERSR-02).

## Look up

The data changes: read it from the CLI, never from memory.

- `./fhevm-npm-cli version list`: the branch release line on the first line, then each published package with its
  central version, its `package.json` version and where it ships. `--check-npmjs`: what npmjs.com holds.
- `./fhevm-npm-cli version list --places`: each derived place, with its file, field, value, writer and sub-rule.
- `./fhevm-npm-cli version releases <key>`: the releases of a package, with each tag's commit and whether `HEAD`
  reaches it. It reads the tags: exit 2 in a shallow clone or without `v*` tags.
- `./fhevm-npm-cli reg --list VERS`: the IDs of the versioning definitions and rules, one per line.
- `./fhevm-npm-cli reg <ID>`: one entry. `reg <ID> --section check`: how its rule is checked.

## Where to work

- Change a version only in `versions.json`, then run `./fhevm-npm-cli version apply`. `--dry-run` prints the writes
  first. Never edit a derived version by hand.
- `version apply` does not write the Hardhat 2 constant (VERSR-02.5): after it, run
  `./fhevm-npm-cli sync hh-v2-constants`.
- To add a published package: add its key to `versions.json` at its place in the manifest's order, then run
  `version apply`.
- `version apply` refuses a change to a package of a previous generation, and, when the tags are fetched, a central
  version below a release, whatever `--allow-downgrade` says. Its other options: `version apply --help`.
- For a VERSR-02 finding, run the command the finding names.

## Verify

- Run `./fhevm-npm-cli check --rule VERSR-<NN> --root .` for 01, 02, 03 and 04. Exit 0: the rule holds. Exit 1: each
  line is a finding, under its sub-rule ID. Exit 2: not decided.
- VERSR-04, and VERSR-01 for a package at `0.0.0`, read the tags: in a shallow clone or without `v*` tags they exit 2.
- No make target runs `check --rule VERSR-<NN>`: run it yourself.
- These rules do not check what npmjs.com holds: `version list --check-npmjs` asks it.
- A version written in a place VERSR-02 does not list, such as a doc page, is not a derived version: no versioning
  check sees it.
