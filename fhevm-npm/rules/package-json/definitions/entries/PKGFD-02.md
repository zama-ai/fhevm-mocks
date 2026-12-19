---
id: PKGFD-02
tag: STABLE
group: package.json fields
name: Entry point
short: 'A string at a path field of a listed package.json, read as a path from its folder: the value of `main`, `module`, `types`, `typings`, `bin`, `package.json#browser`, or a leaf of `exports`, `imports` (starting `.` or `/`), `typesVersions`; its target is that string.'
---

## Definition

An entry point is a string, in a PKGFD-01 listed package.json, at one of these places, that Node, a bundler,
TypeScript or npm reads as a path from the folder of that file:

- the value of `main`, `module`, `types` or `typings`;
- `package.json#browser` when it is a string; when it is an object, each value that is a string starting with `.` or
  `/`;
- `bin` when it is a string; when it is an object, each value;
- each string at any depth of `exports` (a `null` is none);
- each string at any depth of `imports` that starts with `.` or `/` (any other string names a package and is none);
- each string in the arrays of `typesVersions.<range>.<pattern>`.

Its target is that string; where a target may point is PKGFR-01.3. A wildcard target holds `*`; any other target is
exact.

## Test

`./fhevm-npm-cli -vv check package-json-paths` prints one line per entry point it reads: `✅ <key> [<field path>]
<target>`, or `❌ [NR-07] <file>: '<field path>' target '<target>' …` when the target is missing. It does not read
`package.json#browser`, `bin`, `typesVersions` or an `imports` string starting with `/` yet (PKGFI-02).

## Examples

- ✅ `exports["."]["types"]` of `./hardhat/v3/plugin/pkg/package.json`, target `./_types/index.d.ts`: a `types` leaf
  is an entry point, though no module format reads it (PKGFD-03).
- ✅ `exports["./*"]` of `./common-vendored/package.json`, target `./src/*`: a wildcard target.
- ✅ `imports["#esm/*"]` of `./hardhat/v3/plugin/package.json`, targets under `./pkg/`, the folder of another key.
- ✅ `"main": "../x.js"`: an entry point, whose target breaks PKGFR-01.3.
- ❌ An `imports` value `"some-package"`: it names a dependency, not a path.
- ❌ `files`: it lists what the package ships (NR-52), not what a loader opens.
