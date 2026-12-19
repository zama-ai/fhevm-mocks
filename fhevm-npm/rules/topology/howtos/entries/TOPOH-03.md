---
id: TOPOH-03
tag: DRAFT
group: Packages
title: Add a published package
short: When a new package must be published, add its dev owner, its payload, its distribution and its version.
---

1. Add the `dev` entry of the package to `npm-manifest.json`, with `publishedRelPath` `<key>/pkg` (TOPOR-05.1), and
   the `published` entry at that key, with its `distribution` (DISTR-01).
2. When it is npm-distributed, set `pack:tarball` on the dev owner (TOPOR-05.6).
3. Give its `package.json` a `version`, and write the lockfile that `npm install` writes in its installation root:
   no `./fhevm-npm-cli` command writes it yet (LOCKI-20).
4. Commit all of the above before the next step: `version apply` runs only when `versions.json` is the one change.
5. Add its key to `versions.json` at its place in the manifest order (VERSR-01.3), with a value that VERSR-01.4
   allows.
6. Run `./fhevm-npm-cli version apply`.
