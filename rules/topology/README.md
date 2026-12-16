# Topology

Topology is how the workspace is cut into packages: which packages exist, the kind of each, where each installs, and
which package owns which. Read this page before you edit a file, add, remove, move or rename a package, or change
`npm-manifest.json`. Each ID below is one entry, printed by `./fhevm-npm-cli reg <ID>`: terms in
[definitions/](definitions/README.md) (TOPOD), rules in [rules/](rules/README.md) (TOPOR).

## The model

- **Workspace root** (TOPOD-01): the folder that holds `npm-manifest.json`. The git repository root may be above it
  (TOPOD-02).
- **`npm-manifest.json` is the source of truth** (TOPOD-03). A package is a folder with a `package.json`. Each has one
  entry, keyed `./<folder>`, that gives its kind, its membership and its owner. `package.json` files and `workspaces`
  lists follow the manifest; the checks compare them with it. Every `package.json` that git sees has an entry
  (TOPOR-01).
- **Kinds**: each entry has one.

  | Kind                | What it is                                                           | Member | Leaves the workspace |
  | ------------------- | -------------------------------------------------------------------- | ------ | -------------------- |
  | `workspace-root`    | an installation root (TOPOD-04)                                      | no     | no                   |
  | `published`         | what ships, to npm, a mirror repository, or both (TOPOD-06)          | either | yes                  |
  | `dev`               | owns one published package and holds its tooling (TOPOD-08)          | yes    | no                   |
  | `shared-helper`     | code that other packages import (TOPOD-09)                           | yes    | no                   |
  | `internal-consumer` | an end-to-end suite or a template that no package imports (TOPOD-10) | yes    | no                   |
  | `standalone`        | a project with its own lockfile and install (TOPOD-11)               | no     | no                   |
  | `non-package`       | a `package.json` with no name, metadata only (TOPOD-12)              | no     | no                   |

- **Installation roots** (TOPOD-04): the workspace is split into several npm workspaces. Each root has its own
  `package-lock.json` and lists its members by explicit path in `workspaces` (TOPOR-03). `npm install` runs at the
  root, once for all its members. A member names its root in `memberOf` (TOPOD-05).
- **Dev owner and payload** (TOPOD-08, TOPOR-05): a published package sits at `<dev>/pkg/`. The dev package `<dev>/`
  owns it: tests, configuration, scripts and `devDependencies` live there, never in `pkg/`.
- **Generations** (ND-01, ND-02): a family keeps its current and previous generation side by side in sibling folders.
  The previous one is frozen: it changes only on its release branch (R-04, NR-27).
- **Vendored copies** (NR-42b): files copied from upstream or from another package, declared in the manifest. A
  command refreshes them; never edit them by hand.
- **Outside the manifest** (TOPOR-01.1): the validator `fhevm-npm/` and the folders of `inventory.exclude`.

## Look up

The data changes; read it from the CLI, never from memory.

- `./fhevm-npm-cli list-packages`: every entry with its kind. `--discovered`: every `package.json` git sees.
- `./fhevm-npm-cli path-status <path>`: the package, kind, installation root and dev owner of a path, and whether you
  may edit it. Exit 1: frozen or vendored; the `reason` line says what to do instead. `contains` lines name the
  read-only paths below a folder; `path-status .` lists them all.
- `./fhevm-npm-cli reg <ID>`: one entry. `reg --sections <ID>`: its sections, such as `definition` or `rule`.

## Where to work

- Shipped code and runtime or peer dependencies: `<dev>/pkg/` (`src/`, `package.json`).
- Tests, configuration, scripts, `devDependencies`: the dev owner `<dev>/`.
- Install at the `installation root` that `path-status` prints, never in the package folder. `make install` installs
  every root.
- Run `path-status` before you edit a path. Don't edit a path it reports frozen or vendored.

## Before you change

| Change                                 | Read                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| Add or remove a package                | TOPOR-01, TOPOR-03, TOPOR-04                                                         |
| Add a published package                | TOPOR-05, NR-25                                                                      |
| A `workspaces` list                    | TOPOR-03, NR-67                                                                      |
| Move or rename a package               | TOPOR-01.4, TOPOR-03, TOPOR-05.6; Makefile `DIR_*` and `W_*`                         |
| A dependency                           | NR-21 (`check pinned-dependencies`), the Dependencies group of `../fhevm-npm/rules/` |
| `npm-manifest.json` or its schema      | TOPOR-01, TOPOR-02                                                                   |
| Code in `fhevm-npm/` that reads a path | TOPOR-06, and `checks/TOPOR-06.reviewed.txt`                                         |

## Verify

- `./fhevm-npm-cli check --rule TOPOR-<NN> --root .` for 01, 03, 04, 05. Exit 0 today.
- TOPOR-02 and TOPOR-06: the command above exits 2 and names the script to run instead.
  - Baseline: TOPOR-02 exits 2 on a clean tree (TOPOI-03); TOPOR-06 exits 0.
- No make target runs `check --rule`: run them yourself.
- No check covers the order of `workspaces` (TOPOR-03) or NR-67.
