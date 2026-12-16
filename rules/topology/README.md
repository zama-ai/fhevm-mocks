# Topology

Topology is how the workspace is cut into packages: which packages exist, the kind of each, where each installs, and
which package owns which. Read this page before you edit a file, add, remove, move or rename a package, or change
`npm-manifest.json`. Each ID below is one entry: `./fhevm-npm-cli reg <ID>` prints it, `reg --list TOPOD` and
`reg --list TOPOR` list the terms and the rules.

## The model

- **Workspace root** (TOPOD-01): the folder that holds `npm-manifest.json`. The git repository root may be above it
  (TOPOD-02).
- **`npm-manifest.json` is the source of truth** (TOPOD-03). A package is a folder with a `package.json`, and each has
  one entry, keyed `./<folder>`. The entries give each package its kind, its membership, its installation root and its
  dev owner. Every `package.json` that git sees has an entry (TOPOR-01).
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
  root, once for all its members. A member names its root in `memberOf`, omitted when the root is `.` (TOPOD-05).
- **Dev owner and payload** (TOPOD-08, TOPOR-05): a published package sits at `<dev>/pkg/`, and the dev package
  `<dev>/` owns it. An npm-distributed `pkg/` has no `devDependencies` and no scripts: they go on the dev owner
  (TOPOR-05.4).

## Look up

The data changes: read it from the CLI, never from memory.

- `./fhevm-npm-cli list-packages`: every entry with its kind. `--discovered`: every `package.json` git sees.
- `./fhevm-npm-cli path-status <path>`: the package, kind, installation root and dev owner of a path, and whether you
  may edit it. Exit 1 means don't edit it: the status is `frozen` (a previous generation), `vendored` (a copy) or
  `do-not-edit` (the file says so), and each `reason` line says what to do instead. For a folder, `contains` lines
  name what is read-only below it.
- `./fhevm-npm-cli reg <ID>`: one entry. `reg --sections <ID>`: its sections, such as `definition` or `rule`.

## Where to work

- Run `path-status` before you edit a path. Exit 1: don't edit it, follow its `reason`.
- Install at the `installation root` that `path-status` prints, never in the package folder. `make install` installs
  every root.

## Verify

- After a topology change, run `./fhevm-npm-cli check --rule TOPOR-<NN> --root .` for 01, 03, 04 and 05. Exit 0: the
  rule holds. Exit 1: each line is a finding.
- No make target runs `check --rule`: run it yourself.
