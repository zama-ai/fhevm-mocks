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

Not PKGFR-01: which files the package ships, NR-52 and NR-53; which paths `exports` makes public, NR-48; whether a
tarball holds each target, NR-63; whether Node loads a target in its declared format, PKGFR-02.4.

To fix: correct the field, or the build step that writes the target. Never commit a build output to make a target
exist. Files of the previous generation: R-04.

## Check

Script: `./fhevm-npm-cli check --rule PKGFR-01 --root {param:root}`; it decides .1 and .2. Each line is one finding,
under the sub-rule ID it starts with. Exit 0: .1 and .2 hold. Exit 1: findings. Exit 2: not decided, for a missing
target that git ignores (run `make compile`; never build to check) or a listed package.json that the loader refuses.
`./fhevm-npm-cli -vv check package-json-paths --root {param:root}` prints the same findings under `NR-07`, and one
`✅` line per entry point it reads. Holes: .2 accepts a file where a folder is needed (PKGFI-01); `package.json#browser`,
`bin`, `typesVersions` and an `imports` string starting with `/` are unread (PKGFI-02); .3 is not decided and `?` is
read as a wildcard (PKGFI-03); an empty `main`, `module`, `types` or `typings` is a loader refusal with no rule ID
(PKGFI-04). Level: TypeScript (the files).
