---
id: DEPLI-05
tag: TODO
group: Code
title: Attempt first transaction is not checked to be the journal's lowest block
severity: high
short: '`deployments.ts` checks only that `event.json#first` is in `journal.jsonl`, not that it has the lowest block.'
---

## Gap

In `inspectEventFile`, `first` is only required to appear in `journal.jsonl` at its claimed block, not to be the
lowest block in the journal. An aborted attempt dated by a later transaction passes.

## Fix

A test fails first on an attempt whose `first.block` is greater than another transaction's block in `journal.jsonl`.
Then require `first.block` to equal the minimum block in the journal.

Affects DEPLR-02.3.
