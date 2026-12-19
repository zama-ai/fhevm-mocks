---
id: TOPOD-17
tag: STABLE
group: Workspace
name: Path pattern
short: One of the four `$defs` of the workspace manifest's schema that give a path field its form.
---

## Definition

A path pattern is one of the four `$defs` of the schema of the TOPOD-03 workspace manifest that give a TOPOD-16 path
field its form: `packageKey`, `prefixedRelativePath`, `unprefixedRelativePath` and `filename`. The `description` of
each says which values it accepts.

## Test

Run `./fhevm-npm-cli list-path-fields` to see every path field paired with its path pattern.

## Examples

- ✅ `./hardhat/v3/e2e`: matches `packageKey` and `prefixedRelativePath`.
- ❌ `./hardhat//v3`: an empty segment, which no path pattern accepts.
