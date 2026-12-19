---
id: DEPSR-03
tag: GAP
group: Dependencies
short: Forbidden dependencies require exact package exceptions, and manifest-pinned dependencies match verbatim across manifests and lockfiles.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DEPSI-05
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-03 workspace manifest, GENED-02 live generation, DEPSD-02 manifest pin.

Scope: every package keyed in TOPOD-03 (including `{param:root}`), `npm-manifest.json#dependencies`, and every
`package-lock.json` in `{param:root}`.

**DEPSR-03.1** No package in TOPOD-03 declares a package listed in `npm-manifest.json#dependencies.forbidden` (directly
or via an `npm:<forbidden>@...` alias) unless that exact package entry lists `<forbidden>` in `dependencyExceptions`.
Every `<forbidden>` entry in `dependencyExceptions` matches either a direct dependency key or an `npm:<forbidden>@...`
alias declared by that package.

**DEPSR-03.2** Every package in TOPOD-03 declaring a DEPSD-02 manifest pin repeats its spec verbatim; every
`package-lock.json` mirrors that verbatim spec and resolves every installed copy (top-level or nested) to the
DEPSD-02 pinned version (`X.Y.Z`); every pin in `npm-manifest.json#dependencies.pinned` is declared by at least one
package. Role-named pin aliases (`<name>-prev<k>`) are declared only by the `current` GENED-02 live generation
(`npm-manifest.json#generations.<family>.current`).
