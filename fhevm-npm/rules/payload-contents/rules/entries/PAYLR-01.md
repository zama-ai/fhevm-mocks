---
id: PAYLR-01
tag: GAP
group: Payload contents
short: Every npm-distributed payload declares `files` covering every file in its folder (or excluding it with `!`), ships `README.md` and `LICENSE` in `files`, and every published package carries the configured SPDX `license` and a regular `LICENSE` file.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - PAYLI-01
  - PAYLI-02
---

## Rule

Terms: TOPOD-06 published package, DISTD-04 npm-distributed payload, PAYLD-01 payload whitelist.

Scope: every TOPOD-06 published package in `{param:root}` for `.2`, and every DISTD-04 npm-distributed payload for
`.1` and `.3`.

**PAYLR-01.1** Every npm-distributed payload declares a PAYLD-01 `files` whitelist in `package.json`, and every
repository-visible file in its directory is either packed by `npm pack --dry-run` or matched by a `!` pattern in
`files`.

**PAYLR-01.2** Every published package sets `"license"` in `package.json` to `npm-manifest.json#packageJson.published.license`
and contains a regular file named exactly `LICENSE` beside `package.json`.

**PAYLR-01.3** Every npm-distributed payload contains a file named exactly `README.md` beside `package.json` and lists
both `LICENSE` and `README.md` in `files`.
