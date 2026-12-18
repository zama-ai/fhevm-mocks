---
id: GENEI-02
tag: TODO
group: Code
title: check generations skips a copy written at the generation folder itself
short: A local copy whose path is the generation folder, with nothing below it, is not checked.
---

## Gap

`fhevm-npm/base/checks/generations.ts` `parseFamilyDestination` returns nothing for a destination with no path below the generation folder, so such a copy is never checked against GENER-01.4 to GENER-01.6.

## Fix

A test fails first on a copy at `./host-contracts-cleartext/v12`. Then the check judges it as a copy at the root of its generation.

Affects GENER-01.4, GENER-01.5, GENER-01.6.
