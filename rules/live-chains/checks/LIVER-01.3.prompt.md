---
freshSubagent: false
---

Judge LIVER-01.3 on the changes your task made to `fhevm-chains.config.json`.

1. When your task did not edit `fhevm-chains.config.json`, report "LIVER-01.3: nothing in scope" and stop.
2. It is a case when `fhevm-chains.config.json` was edited by hand rather than written by
   `./fhevm-npm-cli sync fhevm-chains --latest`.

Report one line per case, "LIVER-01.3 fhevm-chains.config.json: edited by hand", or "LIVER-01.3 holds" when you
find none.
