---
freshSubagent: false
---

Judge VERSR-04.2 on the runs of `./fhevm-npm-cli version apply` in your task.

1. When no run of your task passed `--allow-downgrade`, report "VERSR-04.2: nothing in scope" and stop.
2. Take each such run. It is a case when it did not pass `--check-npmjs`, or when a destination of the package
   received the central version it accepted. When you cannot tell whether a destination received it, ask the user.

Report one line per case, "VERSR-04.2 <package>: <central version>", or "VERSR-04.2 holds" when you find none.
