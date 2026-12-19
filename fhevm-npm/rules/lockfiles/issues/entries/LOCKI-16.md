---
id: LOCKI-16
tag: TODO
group: Code
title: make install runs no check after its installs
severity: high
short: make install installs the installation roots and runs no check installed-optionals after; check makefile-installs reports it.
---

## Gap

`Makefile:259-264`: `make install` installs the installation roots and runs no check after.
`./fhevm-npm-cli check makefile-installs` reports it at `./Makefile:263` and exits 1.

## Fix

With TOPO Doc's release of the `Makefile`: `make install` runs `./fhevm-npm-cli check installed-optionals` after its installs, and `check makefile-installs`
exits 0.

Affects LOCKR-04.3.
