---
id: VERSI-10
tag: TODO
group: Code
title: The worktree condition of version apply is said nowhere
short: version apply runs only on a clean tree or one unstaged versions.json edit, and neither its --help nor an entry says so.
---

## Gap

`classifyWorktree` (`fhevm-npm/base/version-apply.ts`) lets `version apply`, `--dry-run` included, run only when
`git status --porcelain -- .` prints nothing or exactly ` M versions.json`. `version apply --help` and VERSR-02 do not
say it; X-VERSR-02-DEPRECATED planned the move to `--help`.

## Fix

A test of the `--help` text fails first. Then `version apply --help` states the condition, and VERSR-02's "To
change" cites it.

Affects VERSR-02.
