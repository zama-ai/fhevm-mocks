---
id: VENDR-01
tag: GAP
group: Vendoring
short: A vendored copy is declared once, on its entry, with its kind's fields; a pinned copy records a digest, is restated only in `vendoredFrom`, and shares one `source.commit` with the pinned copies of its live generation from the same repository.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - VENDI-16
  - VENDI-17
---

## Rule

Terms: TOPOD-03 workspace manifest, GENED-02 live generation (named in `npm-manifest.json#generations`), VENDD-01 vendored
copy and its copy owner, VENDD-02 local copy, VENDD-03 pinned copy and its pin, VENDD-04 recorded digest, VENDD-06 same
GitHub repository.

Scope: every vendored copy, as `./fhevm-npm-cli list-vendored --root {param:root}` lists them, and the
`package.json` of every entry.

**VENDR-01.1** A local copy lists `files`; a pinned copy lists none of `files`, `renamed`, `rewrites`; only a pinned
copy lists `deployed`, and `deployedFromOlder` needs `deployed`. Each `renamed` key and `rewrites` file is in `files`;
`renamed` maps no key to itself and no two keys to one name; no rewrite's `to` contains its `from`; no file is in two
`deployedFromOlder` elements. No file under a copy's `relPath` belongs to two copies (of one entry or of two): no two
local copies list one file at one workspace path, and no copy lies at or below a pinned copy's workspace path.

**VENDR-01.2** All the local copies of the workspace share one `source`.

**VENDR-01.3** A pinned copy records a digest.

**VENDR-01.4** Only the workspace manifest declares a copy. An entry holds at most one pinned copy, and the
`package.json` field named by `npm-manifest.json#vendoring.packageJsonField` restates it as `source.repository`,
`source.tag` when present, `source.commit`, `source.from`, and `relPath` without `./` as `to`. No pinned copy, no
provenance field.

**VENDR-01.5** The pinned copies inside one live generation whose `source.repository` names the same GitHub
repository share one `source.commit`, and one `source.tag` where both carry one.

**VENDR-01.6** The copy owner of a vendored copy declares the script `check:vendored-origin`.

**VENDR-01.7** A vendored copy whose `vendored[].reason` no longer holds is deleted, and the entry depends on the
package that ships `source` instead.
