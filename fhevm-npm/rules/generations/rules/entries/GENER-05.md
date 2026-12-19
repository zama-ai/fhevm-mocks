---
id: GENER-05
tag: GAP
group: Generations
short: An agent makes a rotation only when the user asks, and a check command writes the workspace only through an option.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - GENEI-08
  - GENEI-09
---

## Rule

Terms: GENED-04 rotation.

Scope: a rotation of a family, and every `./fhevm-npm-cli check` command, in `{param:root}`.

**GENER-05.1** An agent makes a rotation only when the user asks for it, and, until GENEI-08 closes, asks the user for
its steps.

**GENER-05.2** A change to a `./fhevm-npm-cli check` command never makes it write a file of the workspace, unless the
user asks for the write with an option of the command, such as `check package-json --sort`.
