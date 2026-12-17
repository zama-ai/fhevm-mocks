---
id: TOPOI-19
tag: TODO
group: Code
title: The banner check reads only the first 4,096 bytes of a file
short: A generated banner within the first 15 lines but past the first 4,096 bytes is not read, so TOPOR-01.5 misses it.
---

## Gap

TOPOD-15 counts a banner in the first 15 lines of a file. The check of TOPOR-01.5 and `path-status` read only the first
4,096 bytes, so a banner after long first lines is not seen.

## Fix

A test fails first on a file whose banner sits on line 15 after long lines, then the check reads the first 15 lines
whatever their length.

Affects TOPOR-01.5, TOPOD-15.
