---
id: VENDI-06
tag: TODO
group: Code
title: An owner neither published nor dev throws
short: check vendored-origin throws for a copy whose entry is neither published nor dev.
---

## Gap

`check vendored-origin` resolves the owner of a copy to a `published` or `dev` entry and throws for any other kind
(`base/checks/vendored.ts:324-327`). VENDD-01 makes the entry itself the owner when it is not published.

## Fix

A mutant manifest with a copy on an entry of another kind fails first; then the check grades every owner VENDD-01
names.

Affects VENDR-02.1, VENDR-02.2.
