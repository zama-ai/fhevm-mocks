---
id: VERSH-03
tag: DRAFT
group: Versions
title: Regenerate a version file
short: When a generated version file does not embed its central version, write it again with its generator.
fixes:
  - VERSR-02.3
---

1. Run `./fhevm-npm-cli path-status <file> --json` on the file the finding names. Its `status` must be `generated`;
   when it is not, stop and report.
2. Run the `command` of its reason of `kind` `generated`, from the workspace root. Edit no file: the version comes
   from `versions.json` (VERSD-01).
