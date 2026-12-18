---
id: TOPOD-18
tag: STABLE
group: Workspace
name: Gate
short: 'The recipe of `make check-npm-cli-pre-build`: the `fhevm-npm` checks that need no generated output.'
issues:
  - TOPOI-24
---

## Definition

The gate is the recipe of `make check-npm-cli-pre-build`, in the `Makefile` of the validator's repository: the
`fhevm-npm` checks that need no generated output.

## Test

No command prints the gate (TOPOI-24).

## Examples

- ✅ The line of the recipe that runs `check manifest-coverage`.
- ❌ `./fhevm-npm-cli check --rule TOPOR-06`: no make target runs it, so it is not part of the gate.
