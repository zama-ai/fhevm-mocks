---
id: TOOLR-05
tag: HOLD
group: Tooling
short: No file in the workspace configures, declares, installs, or names any tool listed in `npm-manifest.json#tooling.forbiddenTools`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-08 dev package.

Scope: `{param:root}` (excluding `.git`, `tarballs`, and `docs/`), for every `<tool>` in
`npm-manifest.json#tooling.forbiddenTools`.

**TOOLR-05.1** No file or directory whose name starts with `.<tool>` or `<tool>.config.` exists anywhere in
`{param:root}` (excluding `node_modules`).

**TOOLR-05.2** Every `<tool>` in `npm-manifest.json#tooling.forbiddenTools` is also listed in
`npm-manifest.json#dependencies.forbidden`, and no `package.json` in `{param:root}` (excluding `node_modules`) contains
the substring `<tool>`.

**TOOLR-05.3** No `node_modules/.bin/<tool>` binary exists anywhere in `{param:root}`.

**TOOLR-05.4** No `.sol` file owned by a TOPOD-08 dev package containing `foundry.toml` (excluding vendored roots
declared in `npm-manifest.json#packages.<key>.vendored[].relPath` and generated directories `broadcast`, `cache`,
`dependencies`, `node_modules`, `out`) contains the substring `<tool>`.
