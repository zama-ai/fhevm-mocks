# Distribution

Distribution is what leaves the workspace, to which destinations (npm, Git, Soldeer), and how each copy agrees with
its payload. Read this page before you change `distribution` in `npm-manifest.json`, touch a publish workflow, or sync
a Git destination. Each ID below is one entry: `./fhevm-npm-cli reg <ID>` prints it.

## The model

- **Distribution entry** (DISTD-01): a `published` entry of `npm-manifest.json` that carries `distribution`
  (DISTR-01). Every published entry outside a previous generation carries one; a previous generation never does
  (DISTR-02).
- **Destinations** (DISTD-02): where a distribution entry ships — `npm` (DISTD-04, npm-published when `release: here`,
  never `private` in `package.json`, DISTR-05), `git` (DISTD-05 when no npm release; no two entries share a
  `git.repository`, DISTR-04), or `soldeer`.
- **Render** (DISTD-06): the files a destination must hold for a release. It resolves outside the workspace: no `file:`
  link with `tree` or Soldeer, and each `file:` target of a `rendered` copy is npm-published (DISTR-03). An
  npm-published entry with a `tree` Git copy or a Soldeer copy ships the same files and bytes to both (DISTR-07).
- **Since** (DISTD-08): the first release a destination must hold (`null`: none from here yet). Every declared
  destination exists as soon as declared (DISTR-08), and holds every release from its `since` (DISTR-09 for npm,
  DISTR-10 for Soldeer, DISTR-11 for Git).
- **Git layout, sync mode, and mirror commit** (DISTD-09, DISTD-10, DISTD-16): `lines` or `main` names the refs the
  mirror owns; `one-way` lets only the mirror commit, while `two-way` reconciles external commits through
  `git.sync.base` via an import (DISTD-11), keeping owned values (DISTD-12), compared files (DISTD-07), and
  destination-only files (DISTD-13) apart (DISTR-12).
- **Previous-generation origin** (DISTD-14): where a previous generation's folder is copied from (`repository`,
  `branch`, `pin.commit`, `differs`).
- **Publish guard** (DISTD-15): every workflow job that publishes to npmjs.com or pushes to soldeer.xyz depends on a
  credential-free guard job for that destination (DISTR-06).

## How-tos

- **Add a manifest field** (DISTH-01): when a new field must be added to `npm-manifest.json`, add it to the schema
  first and then to the loader.
- **Guard a publish job** (DISTH-02): when a workflow job publishes to npmjs.com or pushes to soldeer.xyz, add its
  publish guard job before it.

## Look up

The data changes: read it from the CLI, never from memory. Every `<key>` below is a `npm-manifest.json#packages` key
(`./…`, leading `./` optional), listed by `./fhevm-npm-cli version list`.

- `./fhevm-npm-cli version list`: each published package with its central version and where it ships.
- `./fhevm-npm-cli publish order`: the npm-published payloads in dependency order.
- `./fhevm-npm-cli distribution can-publish <key> --to <npm|git|soldeer>`: ask the publish guard whether `<key>` may
  ship to that destination (`--help` for `--ref` and exit codes).
- `./fhevm-npm-cli commands --group "check distribution"` and `./fhevm-npm-cli commands mirror`: targeted destination
  checks (`exists`, `npm`, `soldeer`, `git`, `git-sync`, `guards`, `npm-equals-git`) and mirror commands.
- `./fhevm-npm-cli reg --list DIST`: the IDs of the definitions, rules, and how-tos; `reg --list DISTI`: the issues.
- `./fhevm-npm-cli reg <ID>`: one entry.

## Where to work

- Never edit `since` or `git.sync.base` by hand without checking the destination's history first.
- A publish workflow without the publish guard is refused (DISTR-06).

## Verify

- `./fhevm-npm-cli check --rule DISTR-<NN> --root . --json` for each rule.
- DISTR-01 to DISTR-07 run offline. DISTR-08 to DISTR-12 read the destinations over the network (read-only); an
  unreachable destination exits 2 (`undecided`).
- No release has yet been mirrored through the mirror command (DISTI-07), and no two-way push or import has run here
  (DISTI-08).
