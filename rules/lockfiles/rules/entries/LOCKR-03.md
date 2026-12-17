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

To fix: `./fhevm-npm-cli test-consumer-regenerate-package-lock <consumer>`.

## Check

Script: `./fhevm-npm-cli check --rule LOCKR-03 --root {param:root}`. Each line is one finding, under the sub-rule ID it
starts with. Exit 0: LOCKR-03 holds. Exit 1: findings. Exit 2: not decided. Holes: a payload node with no `file:`
`resolved` passes (LOCKI-08); a `file:` node passes when its folder holds any published package (LOCKI-09); a `link: true`
node passes (LOCKI-10); `peerDependencies` and `optionalDependencies` are not read (LOCKI-11); for .2 any node of the name
passes, wherever it sits (LOCKI-12); an aliased node escapes (LOCKI-13). The version lines of the same code are
VERSR-02.4's. Level: TypeScript (file contents).
