---
id: DISTR-08
tag: HOLD
group: Destinations
short: Every destination a distribution entry declares exists as soon as it is declared.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: DISTD-01 distribution entry, DISTD-02 destination.

Scope: the destinations of every distribution entry, read over the network, whatever their `since` says. Level:
TypeScript, network.

**DISTR-08.1** With `git`, the GitHub repository of `git.repository` exists and can be read without credentials.

**DISTR-08.2** With `npm`, npmjs.com serves the `name` of the entry's `package.json`, at some version, a
placeholder included.

**DISTR-08.3** With `soldeer`, soldeer.xyz knows the project `soldeer.name`, with or without a revision.

## Check

Script: `./fhevm-npm-cli check --rule DISTR-08 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: DISTR-08 holds. Exit 1: findings. Exit 2: not decided, as
for an unreachable destination, never 0. `./fhevm-npm-cli check distribution exists [key] --root {param:root}` prints
the same findings, for one entry or for every entry.
