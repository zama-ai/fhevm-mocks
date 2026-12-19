---
id: DEPLI-06
tag: TODO
group: Code
title: Deploy without event.json skips defining-block order check
severity: high
short: When a deploy omits `event.json`, `deployments.ts` skips checking that the next event's defining block is higher.
---

## Gap

In `inspectStack`, consecutive defining-block ordering runs only when both events have `event.json`, even though a
deploy's `defining` transaction is its last transaction and `journal.jsonl` records every transaction's block.

## Fix

A test fails first when event `01` has a defining block `<=` the highest block in event `00`'s `journal.jsonl`. Then
fall back to the journal's max block when a deploy lacks `event.json`.

Affects DEPLR-03.1.
