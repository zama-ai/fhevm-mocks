---
id: LOCKR-01
tag: GAP
group: Lockfiles
short: Among the manifest entries, exactly the installation roots, `standalone` entries and non-member registered consumers hold a committed `package-lock.json`; `npm install` never writes a consumer lockfile.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - LOCKI-02
  - LOCKI-03
  - LOCKI-04
---

## Rule

Terms: TOPOD-03 workspace manifest, TOPOD-04 installation root, TOPOD-05 member, TOPOD-11 standalone project, LOCKD-01
committed lockfile, LOCKD-02 registered consumer and consumer lockfile.

Scope: the entries of the workspace manifest, as `./fhevm-npm-cli list-packages --root {param:root}` lists them with
their kinds, and the LOCKD-01 committed lockfiles.

**LOCKR-01.1** Each installation root, each TOPOD-11 standalone project, and each LOCKD-02 registered consumer that
is no member, has a LOCKD-01 committed lockfile `package-lock.json` directly in the folder of its key.

**LOCKR-01.2** No other entry of the workspace manifest has a committed lockfile `package-lock.json` directly in the
folder of its key.

**LOCKR-01.3** A consumer lockfile is written only by `./fhevm-npm-cli test-consumer-regenerate-package-lock`, by
`./fhevm-npm-cli version apply` (the `version` of the nodes VERSR-02.4 names), by `./fhevm-npm-cli update dependencies`,
by the hand fix of LOCKR-02.2, and by the node deletion that a `./fhevm-npm-cli check pinned-dependencies` finding
names, followed by the regeneration; never by `npm install` in its holder.

Not LOCKR-01.1, LOCKR-01.2: a lockfile that is not directly in the folder of a key that `list-packages` lists, such
as `fhevm-npm/package-lock.json` or one in a subfolder of an entry; LOCKD-01 still counts it.

To add a lockfile: for a consumer lockfile, `./fhevm-npm-cli test-consumer-regenerate-package-lock <consumer>`; for
any other, `npm install` in its holder. To remove one: delete the file. To fix LOCKR-01.3: `git restore <lockfile>`,
then the fix of LOCKR-03.

## Check

Script: `./fhevm-npm-cli check --rule LOCKR-01 --root {param:root}`. Each line is one finding, under the sub-rule ID it
starts with. Exit 0: LOCKR-01 holds. Exit 1: findings. Exit 2: not decided, also when git cannot list the committed
lockfiles. It decides .1 and .2. Nothing decides .3 (LOCKI-04). `./fhevm-npm-cli check scripts` reports a missing
consumer lockfile a second time (LOCKI-03), and `./fhevm-npm-cli path-status` misnames the writer of a consumer lockfile
(LOCKI-02). Level: TypeScript (files and git).

Agent:

> LOCKR-01.3: in a change to a consumer lockfile that `./fhevm-npm-cli list-lockfiles --root {param:root}` marks
> `consumer`, report each node with `link: true`, and a change that
> `./fhevm-npm-cli test-consumer-regenerate-package-lock` does not explain. Report "LOCKR-01.3 holds" when you find
> nothing.
