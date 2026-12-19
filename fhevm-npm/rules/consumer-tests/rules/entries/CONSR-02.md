---
id: CONSR-02
tag: GAP
group: Consumer tests
short: Consumer tests install linked payloads physically with `--install-links` in a fresh directory outside the workspace, with packages released together installed together.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - CONSI-02
  - CONSI-03
---

## Rule

Terms: DISTD-04 npm-distributed payload, CONSD-01 registered consumer, CONSD-02 isolated consumer run.

Scope: every CONSD-02 isolated consumer run of a CONSD-01 registered consumer in `{param:root}`.

**CONSR-02.1** Each isolated consumer run installs and executes in a fresh directory outside the workspace root,
replacing linked DISTD-04 payload dependencies with absolute `file:` paths and installing with `--install-links`
(`npm ci` when the consumer carries a committed `package-lock.json`, `npm install` otherwise).

**CONSR-02.2** Every installed DISTD-04 payload under the temporary consumer's `node_modules` is a physical copy (not
a symlink) whose real path lies inside the temporary consumer directory.

**CONSR-02.3** DISTD-04 payloads released together are installed together in one clean install.
