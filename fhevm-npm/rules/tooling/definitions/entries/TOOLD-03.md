---
id: TOOLD-03
tag: STABLE
group: Tooling
name: Shared ESLint layout module
short: A file `<dir>/eslint.<lower-kebab>.mjs` in a subdirectory below the workspace root and outside every TOPOD-03 package, shared by at least two packages below `<dir>`.
---

A non-entry ESLint module named `eslint.<lower-kebab>.mjs` placed in a subdirectory below the TOPOD-01 workspace root
(not directly in the workspace root) and outside every package keyed in the TOPOD-03 workspace manifest. It imports
`eslint.base.mjs` by relative path, maps directory paths without declaring `rules:`, and is imported by at least two
packages' `eslint.config.js`, all below its folder.
