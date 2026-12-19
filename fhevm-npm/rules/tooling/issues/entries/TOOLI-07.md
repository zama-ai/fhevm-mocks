---
id: TOOLI-07
tag: TODO
group: Tooling
title: cleanRemoves requires literal export paths and ignores non-manifest generator outputs
severity: medium
short: TOOLR-03.3 (`cleanRemoves`) rejects parent-directory removals and ignores generator outputs outside `export.manifest.json`.
---

## Gap

In `fhevm-npm/base/checks/scripts.ts`, `cleanRemoves` requires the literal file path from `export.manifest.json`, so
removing a parent directory (e.g. `rm -rf pkg/ts` covering `./pkg/ts/index.ts`) fails falsely. Conversely, generator
outputs not listed in `export.manifest.json` are not checked for deletion by `clean:generated`.

Affects TOOLR-03.
