---
id: VENDI-09
tag: TODO
group: Code
title: sync vendored --ci skips and writes
short: '--ci skips a digest-only source with exit 0, and writes the copies.'
---

## Gap

`sync vendored --ci` skips a `"ci": "digest-only"` source with a note and exit 0. It also writes: the copies,
`vendoredFrom` and the local copies (`base/sync-vendored.ts:593-594`).

## Fix

A test fails first for each case; then `--ci` exits 2 for what it does not decide, and writes nothing.

Affects VENDR-02.2, VENDR-03.1, VENDR-03.2, VENDR-03.3.
