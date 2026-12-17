---
id: DISTR-10
tag: GAP
group: Destinations
short: Soldeer holds every release from `soldeer.since`, each equal to its render, and npm holds each of them.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DISTI-06
---

## Rule

Terms: DISTD-01 distribution entry, VERSD-04 release, DISTD-06 render, DISTD-08 since.

Scope: every distribution entry with `soldeer` and a non-`null` `soldeer.since`, and each of its releases from
there, read on soldeer.xyz. Level: TypeScript, network.

**DISTR-10.1** soldeer.xyz serves `soldeer.name~X.Y.Z` for each release `X.Y.Z` from `soldeer.since`, and no
prerelease version.

**DISTR-10.2** Each served zip holds the files of the release's `soldeer` render, with the same bytes.

**DISTR-10.3** npmjs.com serves each release that soldeer.xyz serves. The Soldeer workflow publishes a release only
once npm holds it; a check after the fact sees presence, not order.

## Check

Script: `./fhevm-npm-cli check --rule DISTR-10 --root {param:root}`, run from the validator's repository; until its
issues are closed, it exits 2 and names them. Each line is one finding, under the sub-rule ID it starts with. Exit 0:
DISTR-10 holds. Exit 1: findings. Exit 2: not decided. It runs `./fhevm-npm-cli check distribution soldeer <key> --all`
(planned), or `--release X.Y.Z`. An unreachable registry exits 2.
