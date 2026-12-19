---
freshSubagent: false
---

Judge DOCSR-04.2 on any hand-written product doc page added or modified by your task.

1. If your task neither added nor modified any hand-written `.md` page under a DOCSD-01 docs folder (excluding
   `skills/`, `SUMMARY.md`, and generated error pages), report "DOCSR-04.2 (task-scoped doc prose): nothing in scope"
   and finish this check.
2. Run `./fhevm-npm-cli reg DOCSR-04.2` to read the rule.
3. Inspect each added or modified `.md` page against DOCSR-04.2.

Fix any defect introduced by your task, or report one line per remaining case, "DOCSR-04.2 <path>: <defect>", or
"DOCSR-04.2 (task-scoped doc prose): holds" when none remain.
