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
  - VENDI-19
---

## Rule

Terms: TOPOD-03 workspace manifest, ND-02 live generation (named in `npm-manifest.json#generations`), VENDD-01 vendored copy and its copy owner, VENDD-02 local
copy, VENDD-03 pinned copy and its pin, VENDD-04 recorded digest, VENDD-06 same GitHub repository.

Scope: every vendored copy, as `./fhevm-npm-cli list-vendored --root {param:root}` lists them, and the
`package.json` of every entry.

**VENDR-01.1** A local copy lists `files`; a pinned copy lists none of `files`, `renamed`, `rewrites`; only a pinned
copy lists `deployed`, and `deployedFromOlder` needs `deployed`. Each `renamed` key and `rewrites` file is in `files`;
`renamed` maps no key to itself and no two keys to one name; no rewrite's `to` contains its `from`; no file is in two
`deployedFromOlder` elements. No file under a copy's `relPath` belongs to two copies of an entry: no two local copies list
one file at one `relPath`, and no copy lies at or below a pinned copy's `relPath`.

**VENDR-01.2** All the local copies of the workspace share one `source`.

**VENDR-01.3** A pinned copy records a digest.

**VENDR-01.4** Only the workspace manifest declares a copy. An entry holds at most one pinned copy, and the
`fhevm.vendoredFrom` of its `package.json` restates it as `source.repository`, `source.tag` when present,
`source.commit`, `source.from`, and `relPath` without `./` as `to`. No pinned copy, no `vendoredFrom`.

**VENDR-01.5** The pinned copies inside one live generation whose `source.repository` names the same GitHub
repository share one `source.commit`, and one `source.tag` where both carry one.

**VENDR-01.6** The copy owner of a vendored copy declares the script `check:vendored-origin`.

**VENDR-01.7** A vendored copy whose `vendored[].reason` no longer holds is deleted, and the entry depends on `source`
instead.

## Check

Script: `./fhevm-npm-cli check --rule VENDR-01 --root {param:root}`, run from the validator's repository.
Each line is one finding, under the sub-rule ID it starts with. Exit 0: VENDR-01.1 to VENDR-01.6 hold. Exit 1:
findings. Exit 2: not decided, as when the schema of npm-manifest.json cannot be applied. Level: the schema for .1's
first sentence and .3, each block's `$comment` citing its sub-rule (the loader keeps `digest` optional so that `bump
vendored` loads a new pin); CEL for parts of .1, .4 and .5; TypeScript for the rest of .1, .2, .4 and .6, which move
to CEL when they next change. No command decides .7.

Among their own findings, `./fhevm-npm-cli check scripts` prints those of .6, `./fhevm-npm-cli check cel` those of .5,
`./fhevm-npm-cli check vendored-origin` those of .1 and .4, and `./fhevm-npm-cli sync vendored --check` those of .2, under the tag `vendored-sync`.

Agent:

> For VENDR-01.7: for each element of `vendored` in `{param:root}/npm-manifest.json`, read its `vendored[].reason`
> and check that it still holds: no package ships `source`; the package that does is a TOPOD-13 private development
> package and the entry a TOPOD-06 published package; or `source` must be read at the copy's commit. Report each copy whose reason no longer holds, with the dependency that
> would replace it. Nothing found: "VENDR-01.7 holds".
