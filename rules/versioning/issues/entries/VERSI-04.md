---
id: VERSI-04
tag: TODO
group: Code
title: No command decides VERSR-01.4
short: Only the temporary rules/versioning/checks/VERSR-01.sh decides VERSR-01.4.
---

## Gap

No CLI command reads a central version against its generation's line: `checks/generations.ts` and
`checks/generation-parity.ts` read no central version. Only the temporary `rules/versioning/checks/VERSR-01.sh`
decides VERSR-01.4.

## Fix

As steps 2 and 4 of the migration to VERSR-01 say, each step shown failing first: the facts `central`,
`generationLine` and `releaseLine` in `fhevm-npm/base/cel/facts.ts`; in `celFindings` (`fhevm-npm/base/cel/rules.ts`),
a rule whose fact is absent is not decided, alone; `rules/versioning/checks/VERSR-01.4.cel`, listed in
`fhevm-npm/cel/npm-manifest.rules.json` with `tag: NR-36` until NR-36 is retired.

Affects VERSR-01.4.
