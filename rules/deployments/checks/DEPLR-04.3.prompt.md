---
freshSubagent: false
---

Judge DEPLR-04.3 on the actions your task performed under `deployments/`.

1. When your task did not touch `deployments/` and did not run any deployment tool, report
   "DEPLR-04.3: nothing in scope" and stop.
2. Check whether a deployment tool ran inside an archived record folder under `deployments/` (instead of a copy
   outside `deployments/`), or whether any file inside any archived record under `deployments/` was written by hand
   instead of copied from the tool's output.

Report one line per case, "DEPLR-04.3 <path>: <reason>", or "DEPLR-04.3 holds" when you find none.
