---
id: DEPSR-04
tag: GAP
group: Dependencies
short: The workspace root pins shared dependencies, private packages repeat root specs verbatim, dev packages use `devDependencies` only, published floors equal exact root pins, and non-packages declare no dependencies.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DEPSI-06
  - DEPSI-07
  - DEPSI-08
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-03 workspace manifest, TOPOD-04 installation root, TOPOD-06 published package,
TOPOD-08 dev package, TOPOD-09 shared helper, TOPOD-11 standalone project, TOPOD-12 non-package, TOPOD-13 private
development package, DEPSD-01 exact root pin.

Scope: every package keyed in TOPOD-03 (including `{param:root}`) in `{param:root}`.

**DEPSR-04.1** `{param:root}/package.json` is the single baseline for dependencies shared across the workspace (any
dependency not differing by DEPSD-03 dependency group). Every TOPOD-13 private development package, every private
TOPOD-11 standalone project, and every non-root TOPOD-04 installation root repeats `{param:root}/package.json`'s spec
verbatim for each root-declared dependency it declares. For every DEPSD-01 exact root pin, a TOPOD-13 private
development package declares it if and only if its owned sources or scripts use it, in `dependencies` for a TOPOD-09
shared helper (or `devDependencies` for script-only tools) and `devDependencies` for other TOPOD-13 kinds.

**DEPSR-04.2** Every TOPOD-08 dev package declares dependencies in `devDependencies` only (never `dependencies`,
`peerDependencies`, or `optionalDependencies`).

**DEPSR-04.3** For every TOPOD-06 published package, every entry in `dependencies` or `peerDependencies` that has a
DEPSD-01 exact root pin uses an exact, caret (`^`), or tilde (`~`) spec whose floor equals that exact root pin, and
every exact root pin imported by its owned sources is declared in `dependencies` or `peerDependencies`. (`devDependencies`
on npm-distributed payloads are already forbidden by `TOPOR-05.4`.)

**DEPSR-04.4** A TOPOD-11 standalone project declares every package it imports or invokes in its own `package.json`
without relying on workspace hoisting. A TOPOD-12 non-package declares no dependencies in any dependency section.
