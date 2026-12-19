---
id: PAYLI-01
tag: TODO
group: Code
title: Non-ASCII and control-character filenames fail check published-files
short: '`gitVisibleFiles` uses git default `core.quotePath`, returning escaped paths that do not match npm pack output.'
---

## Gap

With git's default `core.quotePath`, `gitVisibleFiles` returns C-quoted paths for non-ASCII filenames (and line-based
splitting breaks on tabs/newlines), while `npm pack --dry-run` returns raw UTF-8 paths, causing compliant whitelisted
files to be reported as stray.

## Fix

A test fails first on a whitelisted non-ASCII filename. Then pass `-z` (and `-c core.quotePath=false`) in
`gitVisibleFiles` (`fhevm-npm/base/repository.ts`).

Affects PAYLR-01.1.
