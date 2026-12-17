---
id: VENDI-08
tag: TODO
group: Code
title: A file that is not .sol in a pinned folder
short: A writing sync cannot remove a stray file from a pinned folder, and asks to record its digest.
---

## Gap

A file that is not `.sol` in the folder of a pinned copy changes its folder digest. A writing `sync vendored`
leaves it there and asks for the digest to be recorded again, so the command VENDR-02 names cannot restore the copy.

## Fix

A mutant copy with a stray file fails first; then the writing sync removes every file of the folder that is not one of
the copy's files.

Affects VENDR-02.2.
