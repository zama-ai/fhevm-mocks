---
freshSubagent: true
---

Judge LOCKR-01.3 on the consumer lockfiles that your task changed.

1. Run `./fhevm-npm-cli list-lockfiles`. A lockfile marked `consumer` that your task changed is in scope. When none
   is, report "LOCKR-01.3: nothing in scope" and stop.
2. For each lockfile in scope, report each node with `link: true`, and each change that
   `./fhevm-npm-cli test-consumer-regenerate-package-lock <consumer>` does not explain.

Report one line per case, "LOCKR-01.3 <lockfile>: <case>", or "LOCKR-01.3 holds" when you find none.
