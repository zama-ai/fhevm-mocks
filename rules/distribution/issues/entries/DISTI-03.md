---
id: DISTI-03
tag: TODO
group: Code
title: No CEL expression for the manifest constraints
short: DISTR-02 to DISTR-05 have no expression in rules/distribution/checks/.
---

## Gap

`rules/distribution/checks/` does not exist, and `fhevm-npm/cel/npm-manifest.rules.json` lists no DIST expression.
DISTR-03.3 also needs a fact that `fhevm-npm/base/cel/facts.ts` does not give: the manifest key a `file:` link
resolves to.

## Fix

Add that fact. Then one `.cel` per sub-rule, each listed in `npm-manifest.rules.json`, each shown failing first on a
mutant of a copy of the manifest. Needs the data of DISTI-02.

Affects DISTR-02.1, DISTR-02.2, DISTR-03.1, DISTR-03.2, DISTR-03.3, DISTR-04.1, DISTR-05.1.
