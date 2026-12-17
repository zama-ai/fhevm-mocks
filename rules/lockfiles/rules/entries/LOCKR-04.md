---
id: LOCKR-04
tag: GAP
group: Lockfiles
short: After an install, `node_modules` holds every node of the committed lockfile that fits this platform, and every Makefile install target checks it.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - LOCKI-14
  - LOCKI-15
  - LOCKI-16
---

## Rule

Terms: TOPOD-04 installation root, LOCKD-01 committed lockfile.

Scope: the folder of each LOCKD-01 committed lockfile that has a `node_modules`, and the nodes of its `packages` whose
key holds `node_modules/`. A node fits this platform when each of its `os`, `cpu` and `libc` lists admits this
machine's value (`node -p process.platform`, `node -p process.arch`; `glibc` or `musl` on Linux, and no `libc` test
elsewhere). A node without a list is admitted; a list that holds `!value` excludes `value`; a list with entries that
do not start with `!` admits only those values. Exempt: a node with `link: true` or `inBundle: true`, and a node whose
key holds `/node_modules/` after its first segment when the folder at the part of the key before the last
`/node_modules/` does not exist under the lockfile's folder.

**LOCKR-04.1** Each node with `optional: true` or `devOptional: true` that fits this platform has a `package.json` on
disk at its key, under the lockfile's folder.

**LOCKR-04.2** Each other node that fits this platform has a `package.json` on disk at its key, under the lockfile's
folder.

**LOCKR-04.3** Every Makefile target that runs `npm install` or `npm ci` in an installation root, without
`--package-lock-only`, runs `./fhevm-npm-cli check installed-optionals` after it, and fails when it fails.

Not LOCKR-04.3: `make install-npm-cli`, which installs `fhevm-npm/` only, no installation root .

To fix LOCKR-04.1 or LOCKR-04.2: run `npm ci` in the lockfile's folder. To rebuild every tree:
`./scripts/clean-node-modules.sh --force` (`--include-fhevm-npm` for `fhevm-npm/`), then `make install-ci`, then
`npm ci` by hand in each folder `make install-ci` does not install, such as the docs site.

## Check

Script: `./fhevm-npm-cli check --rule LOCKR-04 --root {param:root}`. Each line is one finding, under the sub-rule ID it
starts with. Exit 0: LOCKR-04 holds. Exit 1: findings. Exit 2: not decided. It decides .1 on the installed trees of the
manifest entries only (LOCKI-14), and .3, which `./fhevm-npm-cli check makefile-installs --root {param:root}` also
prints: `make install` breaks it (LOCKI-16). Nothing decides .2 (LOCKI-15). An install that a script starts, not a
Makefile target, is outside .3. Level: TypeScript (the installed tree and the `Makefile`).

Agent:

> LOCKR-04.2: for each lockfile that `./fhevm-npm-cli list-lockfiles --root {param:root}` prints and whose folder holds
> `node_modules`, report each node that is neither `optional` nor `devOptional`, nor a link, fits this platform and has
> no `package.json` at its key under that folder. Report "LOCKR-04.2 holds" when you find nothing.
