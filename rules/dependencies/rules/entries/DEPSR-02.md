---
id: DEPSR-02
tag: GAP
group: Dependencies
short: Private development packages declare every imported package and invoked script binary, non-walking tools list hoisted `node_modules`, and published payloads never import `…-dev` packages.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DEPSI-03
  - DEPSI-04
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-04 installation root, TOPOD-06 published package, TOPOD-13 private development
package.

Scope: every TOPOD-13 private development package, every `foundry.toml`, and every TOPOD-06 published package in
`{param:root}`.

**DEPSR-02.1** Every TOPOD-13 private development package declares in its own `package.json` every non-builtin package
imported by its owned git-visible source, test, or config files (other than itself, in any dependency section) and every
root-declared package whose executable its npm scripts invoke (script-only tools in `devDependencies`).

**DEPSR-02.2** Tools that do not walk up parent directories (such as `forge` via `foundry.toml#libs`) explicitly list
the `node_modules` directory of their TOPOD-04 installation root when they resolve hoisted packages.

**DEPSR-02.3** No source file under a TOPOD-06 published package imports, requires, or re-exports a package whose name
ends in `-dev`.
