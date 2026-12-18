---
id: LOCKR-04
tag: GAP
group: Lockfiles
short: After an install, `node_modules` holds every node of the committed lockfile that fits this platform, and every Makefile install target checks it.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - LOCKI-14
  - LOCKI-16
---

## Rule

Terms: TOPOD-04 installation root, LOCKD-01 committed lockfile.

Scope: the folder of each LOCKD-01 committed lockfile that has a `node_modules`, and its non-link, non-bundled
installed nodes whose `os`, `cpu`, and `libc` constraints fit this machine (excluding nested nodes whose parent folder
is absent).

**LOCKR-04.1** Each node with `optional: true` or `devOptional: true` that fits this platform has a `package.json` on
disk at its key, under the lockfile's folder.

**LOCKR-04.2** Each other node that fits this platform has a `package.json` on disk at its key, under the lockfile's
folder.

**LOCKR-04.3** Every Makefile target that runs `npm install` or `npm ci` in an installation root, without
`--package-lock-only`, runs `./fhevm-npm-cli check installed-optionals` after it, and fails when it fails.

Not LOCKR-04.3: `make install-npm-cli`, which installs `fhevm-npm/` only, no installation root.
