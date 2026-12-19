---
id: GENEI-13
tag: TODO
group: Code
title: No check tells a change to the published previous generation from a change to its copy
severity: high
short: Nothing checks that a file listed in differs only lets the copy build and test in this workspace.
---

## Gap

`check generation-parity` reads that a changed file is listed in `differs`, not why. The first case to settle:
`pkg/README.md` is listed, and lies in the published payload.

## Fix

The owner says which `differs` files may lie in the payload. Then a test fails first on one that may not, and
`check --rule GENER-03` reads `differs`.

Affects GENER-03.4.
