---
name: commit-published-apart
description: Two of the golden rules of the repository - a change to published code goes in commits that hold only published code, the next commit holds its tests, and the doc of each published package goes in commits of its own after them. Use each time you commit, plan commits, or split a change into commits.
---

# Commit published code apart, then its tests, then its doc

Published code is every file under the payload directory of a published package: each `publishedRelPath` of
`npm-manifest.json`, such as `foundry/forge-fhevm-std/pkg`, `hardhat/v3/plugin/pkg`, `hardhat/v2/plugin/pkg`,
`hardhat/v2/fhevm-hardhat-template/pkg` and `host-contracts-cleartext/<vN>/pkg`.

When you commit, unless it is not possible:

1. Put each change to published code in a commit of its own, which changes nothing else. A change can take several
   such commits. A source and its generated copies go in the same commit, even across packages, as
   `host-contracts-cleartext/<vN>/pkg/forge/src/` and `foundry/forge-fhevm-std/pkg/src/_host/`.
2. Make each of these commits build on its own, and do one thing that its message names.
3. Put the tests of those changes in the next commit, with no published code.
4. Commit the rest, such as tooling, docs and rules, in commits of its own.

Write the test first and see it fail, as the reproduce-before-fix rule asks; only the commit order puts the change
before its test.

When published code cannot build or pass the checks without another file in the same commit, the commit holds both,
and its message names each such file and why. When a change has no test, the next commit says why. Ask the user
before any other exception.

## The doc of each published product

The doc of a published package is every file that documents it outside its payload: next to `pkg/`, its
`reference/`, its `docs-site/`, its `docs/` folder and its Markdown files. A doc file inside `pkg/` is published code
(above).

1. Put the doc of each published package in commits of its own: one package's doc, and nothing else, not its code,
   not its tests, not the doc of another package.
2. Put them after the commits of the code and the tests that they document: code, then tests, then doc.
3. Make each doc commit true at that commit.

When the doc cannot pass the checks without another file in the same commit, the commit holds both, and its message
names each such file and why. Ask the user before any other exception.

Rules R-11 and R-12, in `rules/global/rules/entries/`, are the source of this skill. If they differ, the rules win.
