---
freshSubagent: false
---

Judge VENDR-02.3 on the files of vendored copies, and the recorded digests, that your task changed.

1. When your task changed no file that `./fhevm-npm-cli path-status <file>` reports with `status: vendored` or
   `status: frozen`, and no recorded digest, report "VENDR-02.3: nothing in scope" and stop.
2. Take each such file and digest. It is a case when you wrote it by editing it, and not with a `./fhevm-npm-cli`
   command.

Report one line per case, "VENDR-02.3 <file>: edited by hand", or "VENDR-02.3 holds" when you find none.
