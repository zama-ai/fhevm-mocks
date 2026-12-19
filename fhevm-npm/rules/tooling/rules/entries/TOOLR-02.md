---
id: TOOLR-02
tag: GAP
group: Tooling
short: 'Foundry uses one version pin in `npm-manifest.json`, Solidity-owning packages expose `forge:*` scripts, and every non-published Foundry project follows `foundry.base.toml` formatting.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - TOOLI-04
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-03 workspace manifest, TOPOD-04 installation root, TOPOD-06 published package,
TOPOD-08 dev package, TOPOD-11 standalone project, TOPOD-12 non-package, TOOLD-02 portable package.

Scope: `npm-manifest.json#foundry.version`, `foundry.base.toml`, installed `forge`, and packages keyed in the TOPOD-03
workspace manifest in `{param:root}`.

**TOOLR-02.1** `npm-manifest.json#foundry.version` declares the repository's single Foundry version pin, the installed
`forge` version matches it, and no directory keyed in TOPOD-03 (including `{param:root}`) contains a `.foundry-version`
file.

**TOOLR-02.2** Every TOPOD-03 package (excluding TOPOD-04 installation roots and TOPOD-12 non-packages) that owns `.sol`
files (excluding nested packages, `docs/`, and generated or dependency directories) has its tooling owner define
non-empty `forge:fmt`, `forge:fmt:check`, and `forge:lint` scripts. The tooling owner is the single TOPOD-08 dev owner
for a TOPOD-06 published package, the parent `…-dev` package for a TOOLD-02 `<owner>/pkg` template, or the package
itself otherwise.

**TOOLR-02.3** Every non-TOPOD-06 package (excluding TOPOD-04 and TOPOD-12) declaring a non-empty `forge:fmt` script
has a `foundry.toml` in its directory. Every `foundry.toml` under a non-TOPOD-06 package (excluding TOPOD-04 and
TOPOD-12) sets `[profile.default].extends` to `{param:root}/foundry.base.toml` by relative path. Exception: TOPOD-11
standalone projects and TOOLD-02 `<owner>/pkg` templates run outside the workspace and are exempt from `extends`.

**TOOLR-02.4** Every non-TOPOD-06 package (excluding TOPOD-04 and TOPOD-12) with a `foundry.toml` (including TOPOD-11
standalone projects) matches the effective `[fmt]` settings of `{param:root}/foundry.base.toml` as resolved by
`forge config --json`, except `[fmt].ignore`.
