---
id: DEPLI-03
tag: TODO
group: Code
title: Missing or non-string admin in record config skips admin comparison
severity: critical
short: The deployment check compares `config.admin` against `manifest.admin` only when `config.admin` is a string.
---

## Gap

When `config.admin` is missing or not a string, the deployment check skips comparing it against `manifest.admin` and
passes.

## Fix

A test fails first on a missing or non-string `config.admin`. Then require `config.admin` to be a string matching
`manifest.admin` in `fhevm-npm/base/checks/deployments.ts`.

Affects DEPLR-02.2.
