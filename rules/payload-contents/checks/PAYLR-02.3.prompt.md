---
freshSubagent: true
---

Judge PAYLR-02.3 on the `exports` map of each npm-distributed payload in the workspace.

1. Run `./fhevm-npm-cli version list` to identify every npm-distributed payload (entries whose destination includes
   `npm`). When there is none, report "PAYLR-02.3: nothing in scope" and stop.
2. Read the `exports` field in each npm-distributed payload's `package.json` alongside its `README.md`. It is a case
   when `exports` exposes internal or private paths that consumers are not meant to import directly.

Report one line per case, "PAYLR-02.3 <payload>/package.json: <unnecessary export>", or "PAYLR-02.3 holds" when you
find none.
