---
id: PKGFR-05
tag: GAP
group: package.json fields
short: A package.json listed by PKGFD-01 that declares `@types/node` sets `engines.node` to `>=` then `<N>`, `<N>.<M>` or `<N>.<M>.<P>` (digits), and each `@types/node` spec has the major `<N>`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - PKGFI-04
---

## Rule

Terms: PKGFD-01 listed package.json.

Scope: every PKGFD-01 listed package.json (`./fhevm-npm-cli list-packages --root {param:root}`); the rule binds one
that names `@types/node` in `dependencies`, `devDependencies`, `peerDependencies` or `optionalDependencies`.

**PKGFR-05.1** `engines.node` is `>=`, optional spaces, then `<N>`, `<N>.<M>` or `<N>.<M>.<P>`, each placeholder
digits only; `^22.0.0` and `>=22 <23` are none.

**PKGFR-05.2** Each spec of `@types/node` is `<N>`, `<N>.<M>` or `<N>.<M>.<P>`, digits only, alone or after `^` or
`~`, with the `<N>` of .1; `22.x` and `>=22` are none.

Not PKGFR-05: the rest of the `@types/node` spec, NR-31 (every private package repeats the root's spec); the Node
version CI installs, no rule.

To fix: change the `@types/node` spec to the major of `engines.node`, or both when the supported Node changes. Files
of the previous generation: R-04.

## Check

Script: `./fhevm-npm-cli check --rule PKGFR-05 --root {param:root}`. Each line is one finding, under the sub-rule ID it
starts with. Exit 0: PKGFR-05 holds. Exit 1: findings. Exit 2: not decided, for a listed package.json that the loader
refuses. `./fhevm-npm-cli check package-json --root {param:root}` prints the same findings under `NR-13`. Hole: an
`engines.node` that is not a string is a loader refusal with no rule ID (PKGFI-04). Level: TypeScript.
