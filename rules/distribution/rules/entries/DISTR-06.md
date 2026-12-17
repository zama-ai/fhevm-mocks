---
id: DISTR-06
tag: GAP
group: Declaration
short: Every job that publishes to npmjs.com is preceded by the publish guard on the payload it publishes, in that job or in a job it needs.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DISTI-04
---

## Rule

Terms: DISTD-01 distribution entry, DISTD-15 publish guard, VERSD-05 branch release line.

Scope: every job of `{param:root}/.github/workflows/` that publishes to npmjs.com: a step runs `npm publish` or uses an
npm-publish action. A workflow that calls one is covered by the guard of the called workflow. Level: TypeScript.

**DISTR-06.1** The publish guard runs before the job's first write to npmjs.com, in that job or in a job it `needs`,
on the same payload expression as the job chain's `publish pack`; a non-zero exit stops the job.

**DISTR-06.2** The same guard refuses a run whose ref is not the VERSD-05 release branch; with no branch release line,
it refuses every run.
No workflow writes that branch as a literal, such as `ALLOWED_REF`.

To add a publish job: add the guard first.

## Check

Script: `./fhevm-npm-cli check --rule DISTR-06 --root {param:root}`, run from the validator's repository; until its
issues are closed, it exits 2 and names them. Each line is one finding, under the sub-rule ID it starts with. Exit 0:
DISTR-06 holds. Exit 1: findings. Exit 2: not decided. It runs `./fhevm-npm-cli check distribution guards --root
{param:root}` (planned).
