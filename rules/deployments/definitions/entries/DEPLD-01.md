---
id: DEPLD-01
tag: STABLE
group: Deployments
name: Deployment stack
aliases: []
short: One folder `deployments/<chain>/<stack>/` holding the full archived history of one deployed stack.
---

## Definition

A deployment stack is a folder `deployments/<chain>/<stack>/` under the TOPOD-01 workspace root, where `<chain>` is a
host chain key of LIVED-01 `fhevm-chains.config.json` and `<stack>` is the stack's `deploymentId`.

## Test

`./fhevm-npm-cli check deployments -vv` prints every checked record under `deployments/<chain>/<stack>/`.
