---
freshSubagent: false
---

Judge VERSR-04.3 on the commits of your task that change `versions.json`.

1. When no commit of your task changes `versions.json`, report "VERSR-04.3: nothing in scope" and stop.
2. Take each such commit. It is a case when you made it before `./fhevm-npm-cli version apply` ran on the edit it
   holds.

Report one line per case, "VERSR-04.3 <commit>: committed before version apply", or "VERSR-04.3 holds" when you find
none.
