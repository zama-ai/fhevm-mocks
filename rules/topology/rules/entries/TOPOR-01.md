---
id: TOPOR-01
tag: GAP
group: Manifest
short: The workspace manifest lists every package that git sees under the workspace root exactly once, keyed by its folder path, its workspace paths stay inside their root, and the fields that name a package name a key.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - TOPOI-03
  - TOPOI-18
  - TOPOI-19
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-03 workspace manifest, TOPOD-14 discovered set, TOPOD-15 generated banner.

Scope: the workspace manifest, and the discovered set of `{param:root}`, as
`./fhevm-npm-cli list-packages --discovered --root {param:root}` prints its keys.

**TOPOR-01.1** Only what TOPOD-14 removes stays out of the discovered set: not `workspaces`, a name, `private` or the
kind. To keep a generated tree out, ignore it in git.

**TOPOR-01.2** The keys of `packages` equal the keys of the discovered set, each written once.

**TOPOR-01.3** Each workspace path that exists resolves, after following symlinks, inside its root: `{param:root}` for
the `packages` keys (through their `package.json`), `inventory.exclude[]`, `publishedRelPath`, `tarballs.relPath`, the
`docs.products` keys and `generator`, and a string `vendored[].source`; the entry's folder for `vendored[].relPath`
and `generated[].relPath`.

**TOPOR-01.4** `memberOf`, `consumerTests.cjs[]`, `consumerTests.esm[]`, `generations.*.current` and
`generations.*.previous.path` each equal a key of `packages`.

**TOPOR-01.5** Each file that git lists under `{param:root}`, outside a folder of `inventory.exclude` and the
validator's folder, and that carries a generated banner, lies under a `generated[].relPath` or a vendored copy of the
manifest. Each `generated[].relPath` exists.

To add a package:

1. Add its entry to `packages`, keyed by its folder path.
2. Run `./fhevm-npm-cli check --rule TOPOR-02 --root {param:root}`.
   - If it rejects the key: rename the folder, or ignore it in git.

## Check

Script: `./fhevm-npm-cli check --rule TOPOR-01 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: no finding on TOPOR-01.2 to TOPOR-01.5 as the check reads
them; TOPOR-01.1 has no finding of its own, it fixes the set that TOPOR-01.2 compares; the `docs.products` keys and
`generator` of TOPOR-01.3 are not checked until TOPOI-03 closes; a banner past the first 4,096 bytes of a file is not
read for TOPOR-01.5 until TOPOI-19 closes. Exit 1: findings. Exit 2: not decided.
