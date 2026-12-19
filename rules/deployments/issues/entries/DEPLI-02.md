---
id: DEPLI-02
tag: TODO
group: Code
title: Deploy records may omit event.json and packageVersion unconditionally
severity: high
short: The deployment check excuses missing `event.json` and `packageVersion` on any deploy instead of only pre-`toolCommit` records.
---

## Gap

The deployment check allows any `deploy` event to omit `event.json` and `manifest.packageVersion`, instead of
restricting that exemption to pre-`toolCommit` records.

## Fix

A test fails first on a deploy with `manifest.toolCommit` that omits `event.json` or `packageVersion`. Then restrict
the exemption in `fhevm-npm/base/checks/deployments.ts`.

Affects DEPLR-02.1, DEPLR-02.2, DEPLR-03.1.
