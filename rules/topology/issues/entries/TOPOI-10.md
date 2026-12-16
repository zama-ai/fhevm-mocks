---
id: TOPOI-10
tag: TODO
group: Code
title: A published name ending in -dev never shown failing
short: No test shows check names failing on a published package whose name ends in -dev.
---

## Gap

`check names` has the check of TOPOR-04.4, but no test shows it failing.

## Fix

Add a test that fails on a published package named `…-dev`.

Affects TOPOR-04.4.
