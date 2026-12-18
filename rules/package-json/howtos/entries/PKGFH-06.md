---
id: PKGFH-06
tag: DRAFT
group: package.json fields
title: Change the required or excluded fields of a kind
short: Edit the required or excluded list of a kind in npm-manifest.json, then the listed package.json files of that kind.
---

1. Edit `npm-manifest.json#packageJson.<kind>.required` or `….excluded`.
2. Run `./fhevm-npm-cli check --rule PKGFR-03 --json`. For each "fix" item, follow PKGFH-05.
