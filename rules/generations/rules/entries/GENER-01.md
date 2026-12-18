---
id: GENER-01
tag: GAP
group: Generations
short: Every place that names the generations of a family names exactly its two live ones.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - GENEI-01
  - GENEI-02
  - GENEI-12
  - GENEI-15
---

## Rule

Terms: GENED-01 generation family, GENED-02 live generation, VENDD-02 local copy.

Scope: `npm-manifest.json#generations`, `cleartext-config.json#appliesTo.generations`, and the local copies below a
family folder, in `{param:root}`. `./fhevm-npm-cli check generations -vv` prints the families and their live
generations.

**GENER-01.1** Each family names exactly its two live generations, as the schema of `npm-manifest.json` requires.

**GENER-01.2** `current` and `previous.path` are two different dev packages, each in its own folder below the family
folder.

**GENER-01.3** `cleartext-config.json#appliesTo.generations` lists the folder names of the two live generations of one
family, and no other, in any order.

**GENER-01.4** Every local copy below a family folder lies in a live generation.

**GENER-01.5** The local copies of the same `files`, with the same `rewrites` and `renamed`, lie at the same path
below their generation folder, and every live generation has one of them, except the copies of GENER-01.6.

**GENER-01.6** A file whose source name is `<name>-<generation>.<ext>` is copied into that generation only, by a
`vendored` element of its own.

Not TOPOR-01.4: a family key that names no manifest package. Not DISTR-01.7: the fields of `previous.origin`.
