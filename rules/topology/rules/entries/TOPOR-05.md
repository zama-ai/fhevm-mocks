---
id: TOPOR-05
tag: GAP
group: Packages
short: 'Each `published` package has one `dev` owner at `<owner key>/pkg`; the payload carries no development scripts or dependencies, and the owner packs it.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - TOPOI-11
  - TOPOI-12
---

## Rule

Terms: TOPOD-03 workspace manifest, TOPOD-06 published package, TOPOD-08 dev package (dev owner), TOPOD-07
npm-distributed payload.

Scope: the entries of the workspace manifest and the `package.json` of each, as
`./fhevm-npm-cli list-packages --root {param:root}` lists the entries, each with its kind.

**TOPOR-05.1** The `publishedRelPath` of a `dev` entry is its own key followed by `/pkg`.

**TOPOR-05.2** That `publishedRelPath` is the key of a `published` entry.

**TOPOR-05.3** Each `published` entry has exactly one dev owner.

**TOPOR-05.4** The `package.json` of an npm-distributed `published` package has no `devDependencies` key, and no
`scripts` other than `{}`: they go on its dev owner.

**TOPOR-05.5** The `package.json` of a `published` package, mirror-only included, declares no non-empty `forge:fmt` or
`forge:lint`: they and `foundry.toml` go on its dev owner.

**TOPOR-05.6** The dev owner of an npm-distributed package sets `pack:tarball` to the `fhevm-npm` command `publish pack
<its own key>` and nothing else, as in `node ../../fhevm-npm/fhevm-npm.ts publish pack ./host-contracts-cleartext/v14`.

**TOPOR-05.7** Only a `dev` package declares `check:publint` or `test:consumer`.

To add a published package: add its `dev` entry with `publishedRelPath` `<key>/pkg`, the `published` entry at that key,
and `pack:tarball` on the owner when it is npm-distributed.

## Check

Script: `./fhevm-npm-cli check --rule TOPOR-05 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: TOPOR-05 holds. Exit 1: findings. Exit 2: not decided.

Agent: until that command exists, run `rules/topology/checks/TOPOR-05.check.sh {param:root}`, which prints the same
lines and exits the same way. Report each finding once, under its sub-rule ID.
