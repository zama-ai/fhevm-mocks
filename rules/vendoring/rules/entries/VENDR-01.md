---
id: VENDR-01
tag: HOLD
group: Vendoring
short: A vendored copy is declared once, on its entry, with its kind's fields; a pinned copy records a digest, is restated only in `vendoredFrom`, and shares its generation's pin.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: TOPOD-03 workspace manifest, ND-02 live generation, VENDD-01 vendored copy and its owner, VENDD-02 local copy,
VENDD-03 pinned copy and its pin, VENDD-04 recorded digest.

Scope: every vendored copy, as `./fhevm-npm-cli list-vendored --root {param:root}` (planned) lists them, and the
`package.json` of every entry.

**VENDR-01.1** A local copy lists `files`; a pinned copy lists none of `files`, `renamed`, `rewrites`; only a pinned
copy lists `deployed`, and `deployedFromOlder` needs `deployed`. Each `renamed` key and `rewrites` file is in `files`;
`renamed` maps no key to itself and no two keys to one name; no rewrite's `to` contains its `from`; no file is in two
`deployedFromOlder` elements. No destination file belongs to two copies of an entry: no two local copies list one file
at one `relPath`, and no copy lies at or below a pinned copy's `relPath`.

**VENDR-01.2** All local copies share one `source`.

**VENDR-01.3** A pinned copy records a digest.

**VENDR-01.4** Only the workspace manifest declares a copy, except that the `fhevm.vendoredFrom` of an entry's
`package.json` restates its pinned copy, at most one, as `repository`, `tag` when present, `commit`, `from`, and
`relPath` without `./` as `to`. No pinned copy, no `vendoredFrom`.

**VENDR-01.5** The pinned copies inside one live generation from one `repository`, compared without a trailing `/` or
`.git`, share one `commit`, and one `tag` where both carry one.

**VENDR-01.6** The owner of a vendored copy declares the script `check:vendored-origin`.

## Check

Script: `./fhevm-npm-cli check --rule VENDR-01 --root {param:root}`, run from the validator's repository.
Each line is one finding, under the sub-rule ID it starts with. Exit 0: VENDR-01 holds. Exit 1: findings. Exit 2: not
decided. Level: the schema for .1's first sentence and .3, each block's `$comment` citing its sub-rule (the loader
keeps `digest` optional so that `bump vendored` loads a new pin); CEL for the rest, where the loader's checks move when
they next change.

Today `check --rule VENDR-01` runs only the CEL rules, part of .1 and .4: its exit 0 does not decide VENDR-01. Until
phase 4 registers the other checks, the check is `rules/vendoring/checks/VENDR-01.sh {param:root}`, run from the
validator's repository. It runs every command that decides a part of VENDR-01; they print the old IDs and check more
than VENDR-01.
