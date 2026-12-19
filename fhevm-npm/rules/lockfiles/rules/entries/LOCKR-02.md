---
id: LOCKR-02
tag: GAP
group: Lockfiles
short: 'Each committed lockfile is JSON with a `packages` map, has no node marked `"extraneous": true`, and resolves each downloaded node from `https://registry.npmjs.org/`.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - LOCKI-21
---

## Rule

Terms: LOCKD-01 committed lockfile, LOCKD-02 consumer lockfile, LOCKD-03 downloaded node.

Scope: every LOCKD-01 committed lockfile under `{param:root}`, as its Test lists them.

**LOCKR-02.1** No node has `"extraneous": true`, in `packages` or in the lockfile's legacy `dependencies` tree.

**LOCKR-02.2** The `resolved` of each LOCKD-03 downloaded node starts with `https://registry.npmjs.org/`.

**LOCKR-02.3** Each committed lockfile is JSON whose `packages` is an object.

**LOCKR-02.4** A committed lockfile is updated through the registry the machine's `.npmrc` sets, never with
`--registry` to bypass it.
