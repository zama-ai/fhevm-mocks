---
id: PAYLR-04
tag: GAP
group: Payload contents
short: 'Every shipped tarball carries no `file:` dependency specs, carries the central version and every declared entry point, passes registry and audit checks before publication, and is published only from `publish pack` in `publish order`.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - PAYLI-04
---

## Rule

Terms: DISTD-04 npm-distributed payload, VERSD-01 central version, PAYLD-03 shipped tarball.

Scope: every DISTD-04 npm-distributed payload's PAYLD-03 shipped tarball and its publish workflow in `{param:root}`.

**PAYLR-04.1** The shipped tarball carries no `file:` dependency spec, carries the VERSD-01 central version, and
contains every entry point (`main`, `module`, `types`, `typings`, `browser`, `bin`, and `exports` leaves) declared by
its shipped `package.json`.

**PAYLR-04.2** Before publishing to npmjs.com, every rendered dependency range has a satisfying version on npmjs.com,
the payload's own version is absent there, and `npm audit` reports no advisory at or above `high` (with peer
dependencies excluded).

**PAYLR-04.3** Never run `npm publish` directly on a working-tree payload folder; publish only tarballs produced by
`./fhevm-npm-cli publish pack`, in `./fhevm-npm-cli publish order`.

Not PAYLR-04.1: rendered dependency ranges (`VERSR-03.1`).
