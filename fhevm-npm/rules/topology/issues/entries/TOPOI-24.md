---
id: TOPOI-24
tag: TODO
group: Code
title: The gate check reads only the run-fhevm-npm lines
severity: low
short: The TOPOR-06.2 check sees only the gate lines that call `run-fhevm-npm`, allows `check fhetest-consistency` first by its name, and no command prints the gate.
---

## Gap

The check of TOPOR-06.2 reads only the commands that a line of the TOPOD-18 gate passes to `run-fhevm-npm`, so a check
run another way is not seen. It allows `check fhetest-consistency` before `check manifest-coverage` by its name: if
that command starts to load the workspace manifest, the check still passes. It finds a failure that does not stop the
gate only in a few written forms, such as a leading `-` or `|| true`. No `./fhevm-npm-cli` command prints the gate.

## Fix

A test fails first on a gate that runs `./fhevm-npm-cli check names` directly, before `check manifest-coverage`. Then
the check reads every line of the gate, and a command prints the commands of the gate in order, as the check reads
them, each with whether it loads the workspace manifest.

Affects TOPOR-06.2, TOPOD-18.
