---
id: TOPOI-01
tag: TODO
group: Code
title: Quoted paths in the discovered set
short: check manifest-coverage drops a package.json whose path git quotes.
---

## Gap

`check manifest-coverage` reads `git ls-files` without `-z`. Git quotes a path with a non-ASCII character, `"`, `\` or a
control character, and the check drops it from the discovered set.

## Fix

Add a test with such a path that fails first, then read the list with `git ls-files -z`.

Affects TOPOR-01.1.
