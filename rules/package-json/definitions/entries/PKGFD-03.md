---
id: PKGFD-03
tag: STABLE
group: package.json fields
name: Declared module formats
short: The set of `cjs` and `esm` that a listed package.json declares in its fields (`import`/`require` conditions, `module`, `main`, `package.json#type`), never read from the files.
---

## Definition

The declared module formats of a PKGFD-01 listed package.json are a set of `cjs` and `esm`, read from its fields and
never from the files its entry points name:

- `esm` when a key of `exports`, at any depth, is `import`, or when `module` is set;
- `cjs` when a key of `exports`, at any depth, is `require`, or when `main` is set and either `esm` is declared by the
  line above or `package.json#type` is not `module`;
- with neither, `esm` when `package.json#type` is `module`, else `cjs`.

## Test

`./fhevm-npm-cli check package-json` prints an `NR-10` line with the declared module formats of a key whose
`packages.<key>.type` differs ("package.json entry points '<formats>'"); a key with no such line declares its
`packages.<key>.type`, which no command prints today (PKGFI-10).

## Examples

- ✅ The `pkg` of `generations.host-contracts-cleartext.current`: `import` and `require` keys, so `cjs` and `esm`.
- ✅ `./hardhat/v2/plugin/pkg`: a `require` key and `main`, `package.json#type: commonjs`, so `cjs`.
- ✅ `./foundry/forge-fhevm-std/pkg`: no condition, no `main`, no `module`; `package.json#type: module`, so `esm`.
- ✅ `{"type":"commonjs","main":"./index.mjs"}`: `cjs`, though Node loads `./index.mjs` as an ES module (PKGFR-02.4).
