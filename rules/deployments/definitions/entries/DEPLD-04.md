---
id: DEPLD-04
tag: EVOLVING
group: Deployments
name: Legacy flat record
aliases: []
short: A pre-folder deployment stack whose `deploy.config.json` sits directly inside `deployments/<chain>/<stack>/`.
---

## Definition

A legacy flat record is a DEPLD-01 deployment stack that holds `deploy.config.json` directly at its root instead of
inside a `00-deploy-…` DEPLD-02 event record.

## Test

`./fhevm-npm-cli check deployments` prints a relocation note for each legacy flat record present on disk.
