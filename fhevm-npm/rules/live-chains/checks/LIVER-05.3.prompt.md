---
freshSubagent: false
---

Judge LIVER-05.3 on any LIVER-05.2 version mismatch your task addressed.

1. When your task did not address a LIVER-05.2 version mismatch, report "LIVER-05.3: nothing in scope" and stop.
2. It is a case when an expected contract version was written by hand (or a vendored contract's version constants
   were edited by hand) instead of bumping the vendored pin to the release the chains run.

Report one line per case, "LIVER-05.3 <file>: expected version written by hand", or "LIVER-05.3 holds" when you find
none.
