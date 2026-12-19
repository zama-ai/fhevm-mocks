---
id: PKGFI-12
tag: TODO
group: Code
title: The key-order fix writes the previous generation
severity: critical
short: check package-json --sort, a writer under check, rewrites every listed package.json, those R-04 freezes included.
---

## Gap

`sortPackageJson` (`fhevm-npm/base/checks/package-json.ts`) writes each listed package.json out of order, with no
regard to R-04, from a `check` command.

## Fix

`./fhevm-npm-cli sync package-json` writes what `--sort` writes today, refuses a file of the previous generation that
R-04 does not let it change in place, and with `--check` writes nothing and prints the expected order. Shown failing
first on such a file. `--sort` leaves `check package-json` in the same pair of commits.

Affects PKGFR-04.1, PKGFR-04.2.
