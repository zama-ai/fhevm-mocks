---
id: GENEH-01
tag: DRAFT
group: Generations
title: Change a cleartext value
short: To change cleartext-config.json, or to undo a hand edit of a cleartext face (GENER-01.3, GENER-04.1).
fixes:
  - GENER-01.3
  - GENER-04.1
---

1. Edit `cleartext-config.json`, in these cases only:
   - to change a value: the value, its `summary` or its `note`;
   - for a finding of GENER-01.3: `appliesTo.generations`, to the live generations that
     `./fhevm-npm-cli check generations -vv` prints.
2. Run `./fhevm-npm-cli generate cleartext-config`.
3. Run `./fhevm-npm-cli sync vendored --local`: it copies the TypeScript face into the payload of its generation.
