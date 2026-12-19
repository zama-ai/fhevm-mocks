---
id: TOPOD-18
tag: STABLE
group: Workspace
name: Gate
short: 'The workspace pre-build check gate: the validator checks that need no generated output.'
issues:
  - TOPOI-24
---

## Definition

The gate is the workspace pre-build check target in the repository's `Makefile`: the validator checks that need no
generated output.

## Test

No command prints the gate (TOPOI-24).

## Examples

- ✅ The line of the recipe that runs `check manifest-coverage`.
- ❌ `./fhevm-npm-cli check --rule TOPOR-06`: no make target runs it, so it is not part of the gate.
