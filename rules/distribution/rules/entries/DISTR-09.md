---
id: DISTR-09
tag: HOLD
group: Destinations
short: npm holds every release from `npm.since`, each equal to its render.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: DISTD-01 distribution entry, VERSD-04 release, DISTD-04 npm-distributed package, DISTD-06 render, DISTD-08 since.

Scope: every DISTD-04 npm-published entry, and each of its releases from `npm.since`, read on npmjs.com. Level:
TypeScript, network.

**DISTR-09.1** npmjs.com serves `name@X.Y.Z` for each release `X.Y.Z` from `npm.since`.

**DISTR-09.2** Each served tarball matches its recorded integrity, and holds the files of the release's `npm` render,
with the same bytes. For a payload with a build, the render exists where the build ran: the release workflow decides
DISTR-09.2 for the release it publishes, against the tarball its build packed; for an earlier release of such a payload,
DISTR-09.2 is not decided.

**DISTR-09.3** Every job of `{param:root}/.github/workflows/` that writes to npmjs.com is needed by a job with no
credential that runs `check distribution npm <payload> --release <version> --render <tarball>` on the payload its job
chain packs.

Not DISTR-09: which entries `publish rehearse` releases, NR-63.

## Check

Script: `./fhevm-npm-cli check --rule DISTR-09 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: DISTR-09 holds. Exit 1: findings. Exit 2: not decided, as
for an unreachable registry or an earlier release of a payload with a build. `./fhevm-npm-cli check distribution npm
[key] (--all | --release X.Y.Z) --root {param:root}` prints the same findings; with `<key> --release X.Y.Z --render
<tarball>`, the release workflow's comparison after publish.
