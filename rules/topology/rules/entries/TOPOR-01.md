---
id: TOPOR-01
tag: GAP
group: Manifest
short: The workspace manifest lists every package that git sees under the workspace root exactly once, keyed by its folder path, its workspace paths stay inside their root, and the fields that name a package name a key.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - TOPOI-01
  - TOPOI-02
  - TOPOI-03
  - TOPOI-04
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-03 workspace manifest.

Scope: the workspace manifest, and every `package.json` that git lists under `{param:root}`, as
`./fhevm-npm-cli list-packages --discovered --root {param:root}` prints their keys.

**TOPOR-01.1** The discovered set is every `package.json` that git lists under `{param:root}`, tracked or untracked and
not ignored, that exists on disk, minus those inside a folder of `inventory.exclude` or inside the validator's folder
(the one that holds `fhevm-npm.ts`), plus the `package.json` of each `standalone` entry, even if ignored, unless it is
inside an excluded folder. Nothing else removes a package: not `workspaces`, a name, `private` or the kind. To keep a
generated tree out, ignore it in git.

**TOPOR-01.2** The keys of `packages` equal the keys of the discovered set, each written once.

**TOPOR-01.3** Each workspace path that exists resolves, after following symlinks, inside its root: `{param:root}` for
the `packages` keys (through their `package.json`), `inventory.exclude[]`, `publishedRelPath`, `tarballs.relPath`, the
`docs.products` keys and `generator`, and a string `vendored[].source`; the entry's folder for `vendored[].relPath`.

**TOPOR-01.4** `memberOf`, `consumerTests.cjs[]`, `consumerTests.esm[]`, `generations.*.current` and
`generations.*.previous` each equal a key of `packages`.

To add a package: add its entry; a folder path that TOPOR-02 rejects as a key must be renamed or ignored in git.

## Check

Script: `./fhevm-npm-cli check --rule TOPOR-01 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: TOPOR-01 holds. Exit 1: findings. Exit 2: not decided.

Agent: until that command exists, run `rules/topology/checks/TOPOR-01.check.sh {param:root}`, which prints the same
lines and exits the same way. Report each finding once, under its sub-rule ID.
