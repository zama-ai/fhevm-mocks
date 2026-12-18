---
id: GENER-03
tag: GAP
group: Generations
short: The previous generation equals the commit its origin pins, except the files `differs` lists.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - GENEI-11
  - GENEI-13
  - GENEI-16
---

## Rule

Terms: GENED-02 live generation, DISTD-14 previous-generation origin.

Scope: the folder of the previous generation of each family, in `{param:root}`, and the git history of its
repository. `./fhevm-npm-cli check generation-parity -vv` prints each previous generation it compares, with its pin.

**GENER-03.1** Every file of the previous generation equals the file at `pin.commit`, unless `differs` lists it: a
changed, an added and a deleted file alike.

**GENER-03.2** `differs` lists no file that equals the file at `pin.commit`.

**GENER-03.3** The clone holds `pin.commit`, reachable from `branch`; `pin.tag`, when given, resolves to `pin.commit`.
A finding of GENER-03.3 is fixed by fetching the branch, never by editing the pin.

**GENER-03.4** A change to what the previous generation publishes is made on its release branch and reaches the copy
through a new pin. A change that only lets the copy build and test in this workspace is made in the copy, and its file
is listed in `differs`.

An origin of `null` compares nothing: the reply is undecided, with one report item.
