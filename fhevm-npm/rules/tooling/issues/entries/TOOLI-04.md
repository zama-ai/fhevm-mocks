---
id: TOOLI-04
tag: TODO
group: Tooling
title: extendsSharedFoundryConfig uses a line regex and skips subfolder foundry.toml
severity: medium
short: TOOLR-02.3 (`extendsSharedFoundryConfig`) rejects valid TOML table `extends` and spaced headers, and skips `foundry.toml` in subfolders.
---

## Gap

`extendsSharedFoundryConfig` in `fhevm-npm/base/checks/foundry.ts` matches `[profile.default]` and `extends = "..."`
with line regexes, rejecting valid TOML forms Forge accepts (such as `extends = { path = "../../foundry.base.toml",
strategy = "replace-arrays" }` or `[ profile.default ]`). `inspectFoundry` also checks only `foundry.toml` directly
in an inventoried package directory, missing any `foundry.toml` in a subfolder.

Affects TOOLR-02.
