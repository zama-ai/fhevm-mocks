---
id: TOOLD-02
tag: STABLE
group: Tooling
name: Portable package
short: A TOPOD-06 published package or a workspace-native template at `<owner>/pkg` whose parent `<owner>` is a `…-dev` package in TOPOD-03.
---

A package that leaves the workspace for users: either a TOPOD-06 `published` package or a package at `<owner>/pkg`
whose parent `<owner>` is keyed in the TOPOD-03 workspace manifest with a `package.json#name` ending in `-dev`. Its
Prettier and ESLint configurations run outside the workspace.
