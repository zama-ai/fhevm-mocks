---
id: DISTH-02
tag: DRAFT
group: Declaration
title: Guard a publish job
short: Give a job that publishes to npmjs.com or pushes to soldeer.xyz the publish guard (DISTD-15) it needs, before it publishes.
fixes:
  - DISTR-06.1
---

1. In the workflow of the publishing job, add a job that runs the publish guard on the payload that job ships:
   `./fhevm-npm-cli distribution can-publish <key> --to <npm or soldeer> --ref <the ref of the run>`, in the form
   DISTR-06.1 gives the guard's job.
2. Add the new job to the `needs` of the publishing job and, for npm, of every packing job of its chain.
