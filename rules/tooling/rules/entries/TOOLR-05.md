---
id: TOOLR-05
tag: HOLD
group: Tooling
short: No file in the workspace configures, declares, installs, or names Solhint.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-08 dev package.

Scope: `{param:root}` (excluding `.git`, `tarballs`, and `docs/`).

**TOOLR-05.1** No file or directory whose name starts with `.solhint` or `solhint.config.` exists anywhere in
`{param:root}` (excluding `node_modules`).

**TOOLR-05.2** No `package.json` in `{param:root}` (excluding `node_modules`) contains the substring `solhint`.

**TOOLR-05.3** No `node_modules/.bin/solhint` binary exists anywhere in `{param:root}`.

**TOOLR-05.4** No `.sol` file owned by a TOPOD-08 dev package containing `foundry.toml` (excluding vendored roots
declared in `npm-manifest.json#packages.<key>.vendored[].relPath` and generated directories `broadcast`, `cache`,
`dependencies`, `node_modules`, `out`) contains the substring `solhint`.
