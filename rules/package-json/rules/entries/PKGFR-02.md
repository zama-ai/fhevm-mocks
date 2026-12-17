---
id: PKGFR-02
tag: GAP
group: package.json fields
short: Each package.json listed by PKGFD-01 sets `package.json#type` to `module` or `commonjs` (`commonjs` for a key in a `consumerTests.cjs` array, `module` for one in `consumerTests.esm`); `packages.<key>.type` equals its declared module formats; after `make compile`, Node loads each exact JavaScript target of `main`, `module` and `exports` in the format declared for it; `packages.<key>.browser` is `false`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - PKGFI-04
  - PKGFI-05
  - PKGFI-06
  - PKGFI-07
  - PKGFI-08
  - PKGFI-09
  - PKGFI-10
---

## Rule

Terms: TOPOD-03 workspace manifest, PKGFD-01 listed package.json, PKGFD-02 entry point, PKGFD-03 declared module
formats, TOPOD-06 published package.

Scope: every PKGFD-01 listed package.json and its `npm-manifest.json#packages.<key>` entry (TOPOD-03),
`./fhevm-npm-cli list-packages --root {param:root}`.

**PKGFR-02.1** `package.json#type` is `"module"` or `"commonjs"`.

**PKGFR-02.2** The listed package.json of a key in `npm-manifest.json#packages.<P>.consumerTests.cjs`, where `<P>` is
a published key, has `package.json#type` `"commonjs"`; of a key in `….consumerTests.esm`, `"module"`.

**PKGFR-02.3** `npm-manifest.json#packages.<key>.type` is `esm`, `cjs` or `dual` as PKGFD-03 declares `esm`, `cjs` or
both.

**PKGFR-02.4** After `make compile`, Node loads each exact JavaScript target (`.js`, `.mjs`, `.cjs`) in this format:

- a target below an `import` key, or named by `module`: an ES module;
- a target below a `require` key: CommonJS;
- a target named by `main`, or an `exports` string below no `import` or `require` key: CommonJS when PKGFD-03
  declares `cjs`, else an ES module.

Node's format of a target: `.mjs` and `.cjs` by their extension, a `.js` by the `type` of the nearest `package.json`
above it; a `.js` whose nearest `package.json` sets neither `module` nor `commonjs` breaks .4. A target of `bin`,
`imports` or `package.json#browser`, a wildcard target and a `.ts`, `.mts` or `.cts` target are not judged.

**PKGFR-02.5** `npm-manifest.json#packages.<key>.browser` is `false`; a `true` needs a new sub-rule.

Not PKGFR-02: the presence of `packages.<key>.type` and `.browser`, TOPOR-02; which consumers `consumerTests` names,
and that a consumer declares its registered format, NR-54.

To fix .1, .2: edit `package.json#type`. To fix .3: edit `packages.<key>.type` to the declared formats; edit the
fields PKGFD-03 reads instead when a format that `consumerTests` registers is missing (NR-54). To fix .4: the build
step, or the nearest `package.json` of the target. Files of the previous generation: R-04.

## Check

Script: `./fhevm-npm-cli check --rule PKGFR-02 --root {param:root}`; it decides .1 for an absent `type`, .2 for a
consumer in a `test-consumer/cjs` or `test-consumer/esm` folder, and .3. Each line is one finding, under the sub-rule
ID it starts with. Exit 0: those parts hold. Exit 1: findings. Exit 2: not decided, for a listed package.json that the
loader refuses. `./fhevm-npm-cli check package-json --root {param:root}` prints the same findings under `NR-08` and
`NR-10`. Holes: a `type` other than `module` or `commonjs` is a loader refusal with no rule ID (PKGFI-04), and no CEL
rule reads the value (PKGFI-05); for a consumer package, an absent `type` prints the message of a wrong one (PKGFI-06);
.2 reads folder names, not `consumerTests`, so a registered consumer that declares a `require` or `import` key can set
the other `package.json#type` and pass (PKGFI-07); .4 has no check (PKGFI-08); .5 has no check (PKGFI-09), and no
command prints `packages.<key>.browser` (PKGFI-10). Level: TypeScript today; CEL for .1 and .2 (PKGFI-05, PKGFI-07).
