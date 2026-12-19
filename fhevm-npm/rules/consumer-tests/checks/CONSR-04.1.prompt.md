---
freshSubagent: true
---

Judge CONSR-04.1 on every CONSD-01 registered consumer in the workspace.

1. Run `./fhevm-npm-cli reg CONSR-04.1` to read the rule, then run `./fhevm-npm-cli test-consumer --list` to list
   every registered consumer. When there is none, report "CONSR-04.1: nothing in scope" and stop.
2. For each registered consumer, read its `package.json` `test` script, its test-runner config (if any), and its test
   files. It is a case when a suite breaks CONSR-04.1 by running tests that share external state concurrently.

Report one line per case, "CONSR-04.1 <consumer-dir>/package.json: <shared resource run in parallel>", or
"CONSR-04.1 holds" when you find none.
