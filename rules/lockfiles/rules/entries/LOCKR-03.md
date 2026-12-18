---
id: LOCKR-03
tag: GAP
group: Lockfiles
short: "In a consumer lockfile, each node of a published package of the workspace resolves by `file:` to that package's folder, the one the `package.json` depending on it names, never to a registry."
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - LOCKI-08
  - LOCKI-09
  - LOCKI-10
  - LOCKI-11
  - LOCKI-12
  - LOCKI-13
---

## Rule

Terms: TOPOD-06 published package, LOCKD-02 consumer lockfile, LOCKD-03 downloaded node and the package of a node.

Scope: each LOCKD-02 consumer lockfile, as its Test lists them.

**LOCKR-03.1** Each node whose LOCKD-03 package is the `name` of a published package
(`npm-manifest.json#packages.<key>.name`) has a `file:` `resolved` that
names, read from the consumer's folder, the folder of a published package of that `name`. It is neither a LOCKD-03
downloaded node nor a `link: true` node.

**LOCKR-03.2** Each `file:` dependency on the folder of a published package, in the `dependencies`, `devDependencies`,
`peerDependencies` or `optionalDependencies` of the consumer's `package.json` and of each published package that a
LOCKR-03.1 node resolves to, is resolved to that folder by the node npm uses for the depender: the nearest
`node_modules/<package>` found walking up from the depender's own node key (the lockfile's root for the consumer).
Example: a published package depends by `file:` on the current generation's folder of another, so a node resolved to
the previous generation's folder breaks LOCKR-03.2, whatever its `version`, and so does a correct node shadowed by a
nested one.

Not LOCKR-03: the `version` of these nodes, VERSR-02.4; a consumer without a lockfile, LOCKR-01.1; the host of a
downloaded node, LOCKR-02.2 (a node with both findings carries two facts, one per rule).
