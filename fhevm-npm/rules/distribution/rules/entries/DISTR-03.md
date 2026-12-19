---
id: DISTR-03
tag: HOLD
group: Declaration
short: 'A render resolves outside fhevm-mocks: no `file:` link with `tree` or Soldeer; with `rendered`, each `file:` target is npm-published.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: DISTD-01 distribution entry, DISTD-04 npm-distributed package, DISTD-06 render.

Scope: the `dependencies`, `devDependencies`, `peerDependencies`, `optionalDependencies` and `overrides` of the
`package.json` of every distribution entry.

**DISTR-03.1** An entry with `soldeer` has no `file:` link.

**DISTR-03.2** An entry with `git.content.kind: tree` has no `file:` link.

**DISTR-03.3** With `git.content.kind: rendered`, the target of each `file:` link is a DISTD-04 npm-published entry.

Not DISTR-03: what an npm tarball may link to, NR-15. DISTR-07.1 implies DISTR-03.1; CEL decides it sooner.
