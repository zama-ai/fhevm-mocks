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

Scope: the destinations of every distribution entry, read over the network, whatever their `since` says.

**DISTR-08.1** With `git`, the GitHub repository of `git.repository` exists and can be read without credentials.

**DISTR-08.2** With `npm`, npmjs.com serves the `name` of the entry's `package.json`, at some version, a
placeholder included.

**DISTR-08.3** With `soldeer`, soldeer.xyz knows the project `soldeer.name`, with or without a revision.
