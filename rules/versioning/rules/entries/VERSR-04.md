---
id: VERSR-04
tag: GAP
group: Versioning
short: A central version is never below the highest release of its package on the same `X.Y` line that `HEAD` reaches; a previous generation aside.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - VERSI-12
---

## Rule

Terms: VERSD-01 central version, VERSD-04 release.

Scope: each published package with a central version, as `./fhevm-npm-cli version list --root {param:root}` lists
them, except the packages of a previous generation (`npm-manifest.json#generations.<family>.previous.path`); and the releases whose
tag `HEAD` reaches.

**VERSR-04.1** A central version is never below the highest release of its package whose `X.Y` is the central
version's, in SemVer precedence. Equal is allowed.

To fix a finding: raise the central version to at least that release in `versions.json`, then run
`./fhevm-npm-cli version apply`. With the release tags fetched, it refuses any central version below a release; `--allow-downgrade` does not lift that
refusal. It also refuses a changed central version that does not increase against `HEAD:versions.json`;
`--allow-downgrade` lifts that refusal, and only that one.

## Check

Script: `./fhevm-npm-cli check --rule VERSR-04 --root {param:root}`, run where the tags are fetched. Each line is one
finding, under the sub-rule ID it starts with. Exit 0: VERSR-04 holds. Exit 1: findings. Exit 2: not decided, without git, or when the clone
is shallow or holds no `v*` tag. Level: TypeScript (git).
