# Topology

Topology is how the workspace is cut into packages: which packages exist, the kind of each, where each installs, and
which package owns which. Read this page before you edit a file, add, remove, move or rename a package, or change
`npm-manifest.json`. Each ID below is one entry: `./fhevm-npm-cli reg <ID>` prints it.

## The model

- **Workspace root** (TOPOD-01): the folder that holds `npm-manifest.json`. The git repository root may be above it
  (TOPOD-02).
- **`npm-manifest.json` is the source of truth** (TOPOD-03). A package is a folder with a `package.json`, and each has
  one entry, keyed `./<folder>`. The entries give each package its kind, its membership, its installation root and its
  dev owner. Every `package.json` that git sees has an entry, except under a folder of `inventory.exclude` and under
  `fhevm-npm/`, the validator (TOPOD-14, TOPOR-01.1). A file that a generator writes lies under a `generated` path of its entry
  (TOPOR-01.5).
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

## How-tos

- **Add a member** (TOPOH-01): when a package must join an installation root, make it a member of that root.
- **Remove a member** (TOPOH-02): when a package must leave its installation root, undo its membership.
- **Add a published package** (TOPOH-03): when a new package must be published, add its dev owner, its payload, its
  distribution and its version.
- **Declare a generated file** (TOPOH-04): when a generator writes a new file with a generated banner, declare it in the
  `generated` of its entry.

## Look up

The data changes: read it from the CLI, never from memory.

- `./fhevm-npm-cli list-packages`: every entry with its kind. `--discovered`: the TOPOD-14 discovered set.
- `./fhevm-npm-cli path-status <path>`: where a path sits and whether you may edit it. For a folder,
  `--show <kinds>` lists what lies below, such as `--show vendored,generated`. `path-status --help` lists every
  status, option and exit code.
- `./fhevm-npm-cli reg --list TOPOD`: the IDs of the topology definitions, one per line.
- `./fhevm-npm-cli reg --list TOPOR`: the IDs of the topology rules, one per line. `reg --list TOPO` prints both.
- `./fhevm-npm-cli reg <ID>`: one entry. `reg --sections <ID>`: its sections, such as `definition` or `rule`.

## Where to work

- Run `path-status` before you edit a path. Exit 1: don't edit it, follow its `reason`. Exit 0 is no proof that an
  edit is safe.
- A `sensitive` line: the path may leave the workspace. Put nothing private there.
- Run `npm install` at the workspace root `.`, never in the package folder. When `path-status` prints `install in`,
  run it there instead; `install in: none`: nothing installs the package on its own. `make install` installs every
  root.

## Verify

- No make target runs `check --rule`: run it yourself.
- These checks don't cover dependencies or moves. A move, a rename or a dependency change can pass every check and
  still be incomplete.
