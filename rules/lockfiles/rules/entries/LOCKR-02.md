---
id: LOCKR-02
tag: HOLD
group: Lockfiles
short: 'Each committed lockfile is JSON with a `packages` map, has no node marked `"extraneous": true`, and resolves each downloaded node from `https://registry.npmjs.org/`.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: LOCKD-01 committed lockfile, LOCKD-02 consumer lockfile, LOCKD-03 downloaded node.

Scope: every LOCKD-01 committed lockfile under `{param:root}`, as its Test lists them.

**LOCKR-02.1** No node has `"extraneous": true`, in `packages` or in the lockfile's legacy `dependencies` tree.

**LOCKR-02.2** The `resolved` of each LOCKD-03 downloaded node starts with `https://registry.npmjs.org/`.

**LOCKR-02.3** Each committed lockfile is JSON whose `packages` is an object.

To fix LOCKR-02.1: delete the holder's `node_modules` and lockfile, then run `npm install` there; for a consumer
lockfile, run `./fhevm-npm-cli test-consumer-regenerate-package-lock <consumer>` instead, with `--fresh` when the node
stays. Deleting the lockfile, or `--fresh`, picks every version again: review the whole diff, and decide LOCKR-02.2
and LOCKR-05.1 on it before pushing. To fix LOCKR-02.2: in each such `resolved`, replace everything before the
package's own path (`<name>/-/<file>.tgz`) with `https://registry.npmjs.org/`; `integrity` stays valid. LOCKR-01.3
allows this hand edit in a consumer lockfile. Update a lockfile through the registry the machine's `.npmrc` sets,
never with `--registry` to bypass it; then apply this fix. To fix LOCKR-02.3: regenerate the lockfile as for
LOCKR-02.1.

## Check

Script: `./fhevm-npm-cli check --rule LOCKR-02 --root {param:root}`. Each line is one finding, under the sub-rule ID it
starts with. Exit 0: LOCKR-02 holds. Exit 1: findings. Exit 2: not decided, also when git cannot list the committed
lockfiles. It decides .1, .2 and .3 on every LOCKD-01 committed lockfile. Level: TypeScript (file contents).
