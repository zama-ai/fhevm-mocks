---
id: LOCKH-09
tag: DRAFT
group: Lockfiles
title: Relock a version that safe-chain refuses
short: When safe-chain refuses a locked version, report a malware one now; relock a too young one in an installation root, or wait.
fixes:
  - LOCKR-05.1
---

1. When the finding says the version is on the malware list, stop and report it now: this how-to does not move off
   it.
2. When the lockfile is a consumer lockfile, stop and report: wait until the time the finding gives.
3. In the lockfile of an installation root, delete the entry of the node, then run
   `npm install --package-lock-only --before=<cutoff>` in the root, with `<cutoff>` the time 48 hours ago (LOCKI-20),
   and change no direct dependency (LOCKR-05.4). When it fails with `ETARGET`, restore the lockfile, stop and report:
   wait until the time the finding gives.
