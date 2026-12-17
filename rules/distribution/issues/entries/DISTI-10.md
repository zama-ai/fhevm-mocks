---
id: DISTI-10
tag: TODO
group: Code
title: No publish guard for Git and Soldeer
short: distribution can-publish takes --to npm only; --to git and --to soldeer are missing.
---

## Gap

The DISTD-15 publish guard, `distribution can-publish <key> --to npm`, guards npm only. No guard runs before the first
write to a Git or a Soldeer destination.

## Fix

Add `--to git`, which the mirror engine runs before its first write and which refuses a payload with no `git` block,
and `--to soldeer`, one more CI step in the Soldeer workflow, which refuses a payload with no `soldeer` block. Owner
decision, 2026-12-17 (MODEL 10.6, item 4).

Affects DISTD-15.
