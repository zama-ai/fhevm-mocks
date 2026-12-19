---
freshSubagent: false
---

Judge DEPSR-02.3 on any source file under a TOPOD-06 published package added or modified by your task.

1. Run `./fhevm-npm-cli reg DEPSR-02.3` to read the rule. If your task neither added nor modified any source file under
   a TOPOD-06 published package, report "DEPSR-02.3 (task-scoped payload imports): nothing in scope" and finish this
   check.
2. Inspect every added or modified source file under a TOPOD-06 published package against DEPSR-02.3.

Report one line per case, "DEPSR-02.3 <path>: imports dev package `<name>`", or
"DEPSR-02.3 (task-scoped payload imports): holds" when you find none.
