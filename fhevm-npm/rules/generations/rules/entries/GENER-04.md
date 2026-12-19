---
id: GENER-04
tag: GAP
group: Generations
short: '`cleartext-config.json` is the only source of the cleartext values, and every face equals what `generate cleartext-config` writes.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - GENEI-07
  - GENEI-14
---

## Rule

Terms: GENED-03 cleartext face.

Scope: the cleartext faces of `{param:root}`, which `./fhevm-npm-cli check cleartext-config -vv` lists, and every file
that holds a value of `cleartext-config.json`.

**GENER-04.1** Every cleartext face exists and equals what `./fhevm-npm-cli generate cleartext-config` writes from
`cleartext-config.json`.

**GENER-04.2** `cleartext-config.json` is the only source of a value that several languages must agree on: every file
that holds such a value is a cleartext face, or reads one.
