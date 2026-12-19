---
id: LOCKI-20
tag: TODO
group: Code
title: No command installs or relocks the tree of a lockfile
severity: low
short: the lockfiles how-tos run npm install, npm ci and npm install --package-lock-only, which are no fhevm-npm-cli commands.
---

## Gap

A how-to names `./fhevm-npm-cli` commands only (reg-howtos). To write, rebuild or relock the lockfile of an
installation root, or to install its tree again, LOCKH-01, LOCKH-04, LOCKH-07, LOCKH-09 and TOPOH-03 run `npm install`,
`npm ci` or `npm install --package-lock-only --before=<cutoff>` in the holder, and no command does it.

## Fix

A test fails first, then an `./fhevm-npm-cli` command installs, rebuilds or relocks the tree of one lockfile through
the registry the machine's `.npmrc` sets; the how-tos name it instead of npm.

Affects LOCKR-01.1, LOCKR-02.1, LOCKR-02.3, LOCKR-04.1, LOCKR-04.2, LOCKR-05.1.
