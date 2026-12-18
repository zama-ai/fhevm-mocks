---
id: PKGFH-02
tag: DRAFT
group: package.json fields
title: Set the type of a package.json
short: When a listed package.json has no type, a type other than module or commonjs, or the type its consumer folder does not register, edit its type.
fixes:
  - PKGFR-02.1
  - PKGFR-02.2
---

1. Run `./fhevm-npm-cli path-status <file> --json`, with the package.json the finding names. When its `status` is
   `frozen`, stop and report: R-04 governs that file.
2. Set `type` of that package.json to `"module"` or `"commonjs"`: for a consumer, the format that
   `consumerTests` registers it under, `commonjs` for `cjs` and `module` for `esm`.
