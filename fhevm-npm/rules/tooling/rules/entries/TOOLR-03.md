---
id: TOOLR-03
tag: GAP
group: Tooling
short: Private development packages expose common hygiene, `compile`/`build`, generator round-trip, and derived `clean` scripts.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - TOOLI-06
  - TOOLI-07
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-03 workspace manifest, TOPOD-08 dev package, TOPOD-13 private development
package, TOOLD-02 portable package.

Scope: packages keyed in the TOPOD-03 workspace manifest in `{param:root}`.

**TOOLR-03.1** Every TOPOD-13 private development package defines non-empty `lint`, `prettier:check`, `prettier:write`,
`fmt`, and `fmt:check` scripts, where `fmt` invokes the package's write formatters (`prettier:write`, plus `forge:fmt`
when it owns Solidity) and `fmt:check` invokes the corresponding check formatters. Exception: a TOOLD-02 `<owner>/pkg`
template leaves `fmt` and `fmt:check` to `<owner>`, which must define them.

**TOOLR-03.2** Every TOPOD-08 dev package defines a non-empty `compile` script that writes only gitignored output and
never rewrites tracked files. Any `build` script on a TOPOD-13 private development package reaches `fmt:check`, `lint`,
and `compile` through same-package `npm run` references.

**TOOLR-03.3** Every package with one or more `generate:*` scripts defines non-empty `generate` and `clean:generated`
scripts; no package defines `generate` or `clean:generated` without a `generate:*` script. Every `generate:*` script
not listed in `npm-manifest.json#tooling.unaggregatedGenerators` is reachable from `generate` through same-package
`npm run` references, and every entry in `tooling.unaggregatedGenerators` starts with `generate:` and names a script
declared by at least one package. `clean:generated` (expanding same-package `npm run` references) deletes every file
written by the package's `generate:*` scripts, including every output declared in
`npm-manifest.json#tooling.exportManifestFile` when that file exists.

**TOOLR-03.4** Every TOPOD-13 private development package defines a non-empty `clean` script. Expanding same-package
`npm run` references in `clean`: if any script of the package invokes `tsc`, `clean` deletes `.tsbuildinfo` files
(such as `*.tsbuildinfo`); if the package has a `foundry.toml`, `clean` deletes every artifact directory reported by
`forge config --json` (`cache_path`, `out`, `broadcast`).
