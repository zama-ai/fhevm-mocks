---
id: VENDI-10
tag: TODO
group: Code
title: A read failure and a wrong manifest value look alike
short: A failed download is a finding with exit 1, and a wrong value prints as a read failure.
---

## Gap

Every upstream read failure becomes a finding, exit 1 (`base/sync-vendored.ts:333-334`, `:348-349`, `:368-369`),
where VENDR-03 wants exit 2. A wrong manifest value (`from` absent, a folder without `contracts/`, a
`deployedFromOlder` file absent) prints as a read failure, with "the download cache was probably pruned"
(`unreadableTreeMessage`, `:635-650`).

## Fix

A test for each case fails first; then a read failure exits 2, and a missing path at a readable commit is a finding
under VENDR-03.1 or VENDR-03.2.

Affects VENDR-03.1, VENDR-03.2.
