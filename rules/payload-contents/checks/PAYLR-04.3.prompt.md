---
freshSubagent: false
---

Judge PAYLR-04.3 on any publish command or publish workflow edit your task performed.

1. When your task did not run `npm publish` and did not edit a publish workflow, report
   "PAYLR-04.3: nothing in scope" and stop.
2. Check whether `npm publish` (locally or in an edited workflow) targets a working-tree payload folder instead of a
   tarball from `./fhevm-npm-cli publish pack`, or publishes payloads out of `./fhevm-npm-cli publish order`.

Report one line per case, "PAYLR-04.3 <place>: <reason>", or "PAYLR-04.3 holds" when you find none.
