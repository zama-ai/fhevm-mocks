---
id: TOOLR-04
tag: HOLD
group: Tooling
short: Prettier excludes Solidity and re-exports `prettier.base.mjs`, portable configs stay self-contained, and ESLint uses base policy, shared layout modules, and per-package `eslint.config.js`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-03 workspace manifest, TOPOD-04 installation root, TOPOD-06 published package,
TOPOD-08 dev package, TOOLD-02 portable package, TOOLD-03 shared ESLint layout module.

Scope: packages keyed in TOPOD-03 and git-visible ESLint layout modules in `{param:root}` (excluding `fhevm-npm` and
`npm-manifest.json#inventory.exclude`). A "source-empty TOPOD-08 dev owner" is a TOPOD-08 dev package whose directory
contains only `package.json` and `pkg/`.

**TOOLR-04.1** Neither `prettier:check` nor `prettier:write` (including any script they call) targets `.sol` files, and
`{param:root}/prettier.base.mjs` does not load a Solidity Prettier plugin.

**TOOLR-04.2** Prettier config placement and re-export:

- `{param:root}` holds both `prettier.base.mjs` and `prettier.config.js` re-exporting `./prettier.base.mjs`; no other
  Prettier config filename is allowed.
- Other TOPOD-04 installation roots and source-empty TOPOD-08 dev owners hold no Prettier config file.
- Every other non-TOPOD-06 package with `prettier:check` or `prettier:write` holds `prettier.config.js` (and no other
  Prettier config filename) containing only the re-export of `{param:root}/prettier.base.mjs` by relative path
  (`export { default } from '<rel>';` for ESM, or `module.exports = import('<rel>').then((module) => module.default);`
  for CommonJS — `"type": "commonjs"` or omitted — comments ignored). Exception: a TOOLD-02 `<owner>/pkg` template
  holds its own self-contained `prettier.config.js`.

**TOOLR-04.3** In every TOOLD-02 portable package, no Prettier or ESLint config file statically references (via `import`,
`export ... from`, dynamic `import(...)`, or `require(...)` with a literal specifier) a workspace-only package name
(any `dev`, `shared-helper`, `internal-consumer`, or `workspace-root` package in TOPOD-03) or a relative or absolute
path resolving outside the package's directory.

**TOOLR-04.4** ESLint policy and entry placement:

- `{param:root}` holds `eslint.base.mjs` (the policy layer) and no other ESLint config file.
- Other TOPOD-04 installation roots and source-empty TOPOD-08 dev owners hold no ESLint config file.
- Inside any other package, `eslint.config.js` is the sole accepted ESLint config filename; every non-TOPOD-06 package
  with a `lint` script must hold it.

**TOOLR-04.5** Every non-entry `eslint.*.{js,mjs,cjs,ts,mts,cts}` file (other than `{param:root}/eslint.base.mjs`)
conforms to TOOLD-03.
