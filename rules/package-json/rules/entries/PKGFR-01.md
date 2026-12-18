---
id: PKGFR-01
tag: GAP
group: package.json fields
short: After `make compile`, the target of every entry point of each package.json listed by PKGFD-01 exists, starts with `./` and stays inside its folder; a wildcard target needs its folder; an exact `exports`, `types` or `typings` target is a file.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - PKGFI-01
  - PKGFI-02
  - PKGFI-03
  - PKGFI-04
---

## Rule

Terms: PKGFD-01 listed package.json, PKGFD-02 entry point.

Scope: every PKGFD-02 entry point of every PKGFD-01 listed package.json (`./fhevm-npm-cli list-packages --root
{param:root}`), after `make compile`: a target that `./fhevm-npm-cli path-status <target>` reports `status: ignored` is
build output.

**PKGFR-01.1** An exact target names a file or a folder that exists.

**PKGFR-01.2** For a wildcard target (PKGFD-02), the text before its first `*`, cut after its last `/`, names a folder
that exists. Example: `./abi/*.json` needs the folder `./abi`; `./src/x*` needs `./src`.

**PKGFR-01.3** A target is a non-empty string, starts with `./` and has no `..` segment; an exact target of `exports`,
`types` or `typings` names a file, never a folder.

**PKGFR-01.4** No build output is committed to make a target exist.

Not PKGFR-01: which files the package ships, NR-52 and NR-53; which paths `exports` makes public, NR-48; whether a
tarball holds each target, NR-63; whether Node loads a target in its declared format, PKGFR-02.4.
