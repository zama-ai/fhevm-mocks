---
id: DISTR-06
tag: HOLD
group: Declaration
short: Every job that publishes to npmjs.com or pushes to soldeer.xyz needs a job of its own, with no credential, that runs the publish guard on that destination.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: DISTD-01 distribution entry, DISTD-15 publish guard, VERSD-05 branch release line.

Scope: every job of `{param:root}/.github/workflows/` that publishes to npmjs.com (a step runs `npm publish` or uses
an npm-publish action) or to soldeer.xyz (a step runs `forge soldeer push` without `--dry-run`). A workflow that calls
one is covered by the guard of the called workflow. Level: TypeScript.

**DISTR-06.1** The publish guard on that destination (`--to npm`, `--to soldeer`) runs in a job that the publishing job
`needs`; a non-zero exit stops the job. For npm, every packing job of the chain needs it too, and it checks the same
payload expression as the chain's `publish pack`. The guard's job neither packs nor publishes, holds no
`id-token: write` and reads no `secrets.`.

**DISTR-06.2** The same guard refuses a run whose ref is not the VERSD-05 release branch; with no branch release line,
it refuses every run.
No workflow that holds such a job writes that branch as a literal, such as `ALLOWED_REF`; the guard computes it.

To add a publish job: add the guard first.

## Check

Script: `./fhevm-npm-cli check --rule DISTR-06 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: DISTR-06 holds. Exit 1: findings. Exit 2: not decided, as
for a workflow its reader cannot read. `./fhevm-npm-cli check distribution guards --root {param:root}` prints the same
findings, with each guarded job under `-v`.
