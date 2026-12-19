---
id: PAYLI-02
tag: TODO
group: Code
title: Symlink or wrong-case LICENSE passes on Git-only payloads
short: '`check package-json` follows symlinks via `statSync` and accepts wrong-case `license` on case-insensitive disks.'
---

## Gap

On a Git-only published payload, replacing `LICENSE` with a symlink passes because `statSync` follows links, and a
wrong-case `license` file passes on case-insensitive filesystems (only Linux CI catches it).

## Fix

A test fails first on a symlinked `LICENSE` and a wrong-case `license`. Then use `lstatSync` and verify exact
filename casing via directory entries in `fhevm-npm/base/checks/package-json.ts`.

Affects PAYLR-01.2.
