---
freshSubagent: false
---

Judge LOCKR-05.3 on the committed lockfiles that your task changed.

1. When your task changed no committed lockfile, report "LOCKR-05.3: nothing in scope" and stop.
2. When you ran `make check-safechain` on the change yourself, before any push, report "LOCKR-05.3 holds".
3. Otherwise, ask the user whether it ran before the push. Report "LOCKR-05.3 holds" on yes,
   "LOCKR-05.3 <lockfile>: not run" on no, and "LOCKR-05.3 not decided" when nobody can say.
