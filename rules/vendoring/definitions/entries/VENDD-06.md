---
id: VENDD-06
tag: STABLE
group: Vendoring
name: Same GitHub repository
short: Two GitHub repository URLs name the same repository when they are equal without a trailing `/`, a trailing `.git`, and ASCII case.
---

## Definition

Two `https://github.com/<owner>/<name>` URLs name the same GitHub repository when they are equal after each one loses
a trailing `/`, then a trailing `.git`, with ASCII letters compared without case: GitHub reads `<owner>` and `<name>`
without case.

## Test

`https://github.com/Zama-ai/FHEVM.git/` and `https://github.com/zama-ai/fhevm` name the same GitHub repository;
`https://github.com/zama-ai/fhevm-solidity` does not. `./fhevm-npm-cli check --rule VENDR-01` compares
`source.repository` values this way (VENDR-01.5).
