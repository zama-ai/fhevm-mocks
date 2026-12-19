---
freshSubagent: true
---

Judge VENDR-01.7 on every vendored copy of the workspace.

1. Run `./fhevm-npm-cli list-vendored --reasons`. When it lists no copy, report "VENDR-01.7: nothing in scope" and
   stop.
2. Take each copy it lists. It is a case when its reason no longer holds: the package that ships its source could now
   be a dependency of the copy's entry instead.

Report one line per case, "VENDR-01.7 <entry> <copy>: <package that would replace it>", or "VENDR-01.7 holds" when you
find none.
