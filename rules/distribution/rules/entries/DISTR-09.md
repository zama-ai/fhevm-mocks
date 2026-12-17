---
id: DISTR-09
tag: GAP
group: Destinations
short: npm holds every release from `npm.since`, each equal to its render.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DISTI-06
---

## Rule

Terms: DISTD-01 distribution entry, VERSD-04 release, DISTD-04 npm-distributed package, DISTD-06 render, DISTD-08 since.

Scope: every DISTD-04 npm-published entry, and each of its releases from `npm.since`, read on npmjs.com. Level:
TypeScript, network.

**DISTR-09.1** npmjs.com serves `name@X.Y.Z` for each release `X.Y.Z` from `npm.since`.

**DISTR-09.2** Each served tarball matches its recorded integrity, and holds the files of the release's `npm` render,
with the same bytes.

Not DISTR-09: which entries `publish rehearse` releases, NR-63.

## Check

Script: `./fhevm-npm-cli check --rule DISTR-09 --root {param:root}`, run from the validator's repository; until its
issues are closed, it exits 2 and names them. Each line is one finding, under the sub-rule ID it starts with. Exit 0:
DISTR-09 holds. Exit 1: findings. Exit 2: not decided. It runs `./fhevm-npm-cli check distribution npm <key> --all`
(planned), or `--release X.Y.Z` for one release. An unreachable registry exits 2.

Until then: `rules/distribution/checks/DISTR-09.sh`, run from the validator's repository. It runs `forge-mirror.sh npm`
for `./foundry/forge-fhevm-std/pkg` only, once per release tag; a read failure counts as a finding. Exit 0 proves
nothing on the other entries or the open issues.
