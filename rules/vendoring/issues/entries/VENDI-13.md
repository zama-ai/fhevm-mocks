---
id: VENDI-13
tag: TODO
group: Code
title: The download cache is trusted on a file count
short: A cached upstream tree is reused when its number of files matches.
---

## Gap

The download cache reuses a tree when its number of files matches (`base/vendored-download.ts:153-191`). VENDR-03
reads upstream through it.

## Fix

Investigate first whether the archive is hash-checked when it is downloaded. If a changed file can pass, a test that
alters a cached file fails first; then the cache checks each file.

Affects VENDR-03.1, VENDR-03.2, VENDR-03.3.
