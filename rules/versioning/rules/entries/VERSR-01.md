---
id: VERSR-01
tag: HOLD
group: Versioning
short: "`versions.json` gives each published package one canonical SemVer central version, in manifest order, on its generation's line, else on the branch release line; `0.0.0` before a first release."
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: TOPOD-03 workspace manifest, TOPOD-04 installation root, TOPOD-06 published package, VERSD-01 central version,
VERSD-04 release, VERSD-05 branch release line and line, GENED-02 live generation.

Scope: the published packages, as `./fhevm-npm-cli list-packages --root {param:root}` lists them, and the keys of
`{param:root}/versions.json#packages`.

**VERSR-01.1** Each central version is canonical SemVer: `x.y.z` or `x.y.z-pre`, with no leading zero in a numeric
identifier, the prerelease included, and no build metadata.

**VERSR-01.2** `versions.json#packages` has one key per published package, its manifest key, and no other key.

**VERSR-01.3** Its keys follow the order of the manifest's `packages`, as `npm-manifest.json` writes them
(`list-packages` and `version list` sort by key); a VERSR-01.3 finding prints the expected order.

**VERSR-01.4** The central version of a package inside the folder of a live generation starts with the line of that
folder, followed by `.`; any other starts with the branch release line followed by `.`. A generation in
`NEVER_RELEASED_GENERATIONS`, or an absent branch release line, gives nothing to check. Exempt: a package with no
VERSD-04 release whose central version is `0.0.0`.
