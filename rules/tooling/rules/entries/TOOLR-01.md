---
id: TOOLR-01
tag: GAP
group: Tooling
short: Every literal local path in an owned `tsconfig*.json` exists, and every `tsc` invocation targeting a solution-style tsconfig uses build mode (`tsc -b`).
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - TOOLI-02
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-03 workspace manifest, TOOLD-01 solution-style tsconfig.

Scope: every owned `tsconfig*.json` under `{param:root}` (excluding generated and dependency directories) and every
`tsc` invocation in `{param:root}`.

**TOOLR-01.1** Every literal local path (no `*` or `?` glob) named in `include`, `exclude`, `files`,
`references[].path`, or relative `extends` (string or string array) of an owned `tsconfig*.json` exists on disk.
Conventional transient build-output directory names (exact entry name without leading `./`, such as `node_modules`,
`artifacts`, `cache`, `typechain`, `typechain-types`, `out`, `dependencies`, `tarballs`) are exempt. For
`references[].path`, `<path>`, `<path>.json`, or `<path>/tsconfig.json` satisfies existence.

**TOOLR-01.2** Every `tsc` invocation whose target resolves to a TOOLD-01 solution-style tsconfig uses build mode
(`-b` or `--build`), never project mode (`-p`, `--project`) or bare `tsc`. Non-TOOLD-01 tsconfigs may use either mode.
