---
freshSubagent: false
---

Judge DOCSR-04.1 on any PUBAPID-01 reference JSON file added or modified by your task.

1. If your task neither added nor modified any item JSON file under a `<package>/reference/` directory (excluding
   `groups.json`), report "DOCSR-04.1 (task-scoped reference prose): nothing in scope" and finish this check.
2. Run `./fhevm-npm-cli reg DOCSR-04.1` to read the rule.
3. Inspect prose strings (`doc` and parameter, return, and field descriptions) in each added or modified item JSON file
   against DOCSR-04.1.

Fix any defect introduced by your task, or report one line per remaining case, "DOCSR-04.1 <path>: <defect>", or
"DOCSR-04.1 (task-scoped reference prose): holds" when none remain.
