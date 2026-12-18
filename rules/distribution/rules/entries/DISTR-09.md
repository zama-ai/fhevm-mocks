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

Scope: every DISTD-04 npm-published entry, and each of its releases from `npm.since`, read on npmjs.com.

**DISTR-09.1** npmjs.com serves `name@X.Y.Z` for each release `X.Y.Z` from `npm.since`.

**DISTR-09.2** Each served tarball matches its recorded integrity, and holds the files of the release's `npm` render,
with the same bytes. For a payload with a build, the render exists where the build ran: the release workflow decides
DISTR-09.2 for the release it publishes, against the tarball its build packed; for an earlier release of such a payload,
DISTR-09.2 is not decided.

**DISTR-09.3** Every job of `{param:root}/.github/workflows/` that writes to npmjs.com is needed by a job with no
credential that runs `check distribution npm <payload> --release <version> --render <tarball>` on the payload its job
chain packs.

Not DISTR-09: which entries `publish rehearse` releases, NR-63.
