---
id: VENDI-25
tag: TODO
group: Code
title: No CI job runs check --rule VENDR-03
severity: critical
short: VENDR-03 reads upstream and needs forge, and no CI job runs it, so a pin that disagrees with its upstream reaches main.
---

## Gap

`check --rule VENDR-03` reads each pinned copy's upstream over the network and needs `forge` at `foundry.version`. No
workflow of `.github/workflows/` runs it, so it is decided only when someone runs it by hand.

## Fix

A CI job, with `forge` at `foundry.version`, runs `./fhevm-npm-cli check --rule VENDR-03` and fails on exit 1.

Affects VENDR-03.1, VENDR-03.2, VENDR-03.3, VENDR-03.4.
