---
freshSubagent: false
---

Judge TOOLR-03.2's untracked-output invariant on any `compile` script affected by your task.

1. Run `./fhevm-npm-cli reg TOOLR-03.2` to read the rule. If your task neither added nor modified a `compile` script
   nor any script that a `compile` script calls, report "TOOLR-03.2 (task-scoped compile outputs): nothing in scope"
   and stop.
2. For every `compile` script that was added, was modified, or calls a script modified by your task, inspect the
   output paths it writes and verify that every output path is gitignored and never overwrites a git-tracked file.

Report one line per case:

- "TOOLR-03.2 <pkg>/package.json: `compile` writes tracked file `<path>`"
- "TOOLR-03.2 <pkg>/package.json: `compile` writes non-gitignored path `<path>`"

Or report "TOOLR-03.2 (task-scoped compile outputs): holds" when you find none.
