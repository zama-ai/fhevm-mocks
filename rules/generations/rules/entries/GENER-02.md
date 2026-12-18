---
id: GENER-02
tag: GAP
group: Generations
short: Only the current generation is used; the previous one serves the upgrade suite of the current one alone.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - GENEI-03
  - GENEI-04
  - GENEI-05
  - GENEI-06
  - GENEI-10
---

## Rule

Terms: GENED-01 generation family, GENED-02 live generation, TOPOD-05 member, TOPOD-08 dev package.

Scope: the `package.json` of every manifest package, the payloads of the dev packages of each family, and the
`Makefile`, in `{param:root}`. `./fhevm-npm-cli list-packages` lists the manifest packages.

**GENER-02.1** A dependency on a package of a family targets the current generation, unless its source belongs to the
same generation as its target (GENED-02), or it is the one of GENER-02.2.

**GENER-02.2** The current dev package itself may depend on the previous dev package itself, in `devDependencies`
only.

**GENER-02.3** A version spec on a name that several generations publish is the exact version of one of them.

**GENER-02.4** The payload that a family dev package names in `publishedRelPath` is a manifest package; the payload of
the current generation is a member, the payload of the previous one is not.

**GENER-02.5** The current dev package has a non-empty script `test:upgrade`; the previous dev package has no script
`test:upgrade` and no script whose name starts with `test:upgrade:`.

**GENER-02.6** The `Makefile` runs a `test:upgrade` or `test:upgrade:*` script of the current dev package only.

**GENER-02.7** The script `test` of a family dev package runs neither a `test:upgrade` script nor the commands of one.

Not TOPOR-05.1: a dev package with no `publishedRelPath`.
