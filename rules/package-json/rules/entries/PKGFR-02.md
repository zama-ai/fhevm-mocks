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
