---
id: DISTR-03
tag: GAP
group: Declaration
short: 'A render resolves outside fhevm-mocks: no `file:` link with `tree` or Soldeer; with `rendered`, each `file:` target is npm-published.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DISTI-03
---

## Rule

Terms: DISTD-01 distribution entry, DISTD-04 npm-distributed package, DISTD-06 render.

Scope: the `dependencies`, `devDependencies`, `peerDependencies`, `optionalDependencies` and `overrides` of the
`package.json` of every distribution entry. Level: CEL.

**DISTR-03.1** An entry with `soldeer` has no `file:` link.

**DISTR-03.2** An entry with `git.content.kind: tree` has no `file:` link.

**DISTR-03.3** With `git.content.kind: rendered`, the target of each `file:` link is a DISTD-04 npm-published entry.

Not DISTR-03: what an npm tarball may link to, NR-15. DISTR-07.1 implies DISTR-03.1; CEL decides it sooner.

## Check

Script: `./fhevm-npm-cli check --rule DISTR-03 --root {param:root}`, run from the validator's repository; until its
issues are closed, it exits 2 and names them. Each line is one finding, under the sub-rule ID it starts with. Exit 0:
DISTR-03 holds. Exit 1: findings. Exit 2: not decided. Each sub-rule is an expression in
`rules/distribution/checks/<sub-rule>.cel`, listed in `fhevm-npm/cel/npm-manifest.rules.json`. It reads `package.json`
through `fhevm-npm/base/cel/facts.ts`; DISTR-03.3 needs one new fact, the key a `file:` link resolves to.
