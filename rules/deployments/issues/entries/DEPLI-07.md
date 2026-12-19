---
id: DEPLI-07
tag: TODO
group: Code
title: Attempt linking through a kept manifest copy fails before the copy allowance runs
severity: high
short: '`deployments.ts` resolves an attempt target by exact manifest path, rejecting a byte-identical copy in the attempt folder.'
---

## Gap

In `inspectStack` (`fhevm-npm/base/checks/deployments.ts`), an aborted attempt's target event is looked up by exact
`previous.path` match against stack events before `checkPrevious` runs, so an attempt linking through a byte-identical
copy kept inside its own folder fails.

## Fix

A test fails first on an attempt linking via a kept copy in its own folder. Then resolve the target event by the
copy's `sha256` when exact path lookup misses, and pass it to `checkPrevious`.

Affects DEPLR-03.3.
