---
kind: rules
prefix: VEND
groups:
  Vendoring: Read these rules before you add, change or remove a vendored copy, move a pin, or edit a file under a copy.
---

# Vendoring rules

How the workspace declares the files it copies from a local folder or from an upstream repository, what those copies
must hold, and how they follow upstream. The terms are in [definitions/](../definitions/README.md), `VENDD-<NN>`.

## Rule tags until `make ci` runs these checks

`./fhevm-npm-cli check --rule` does not decide these rules yet: the scripts in [checks/](../checks/) run by hand, from
the validator's repository. That gap holds for every rule, so the rule tag leaves it out. A rule is `HOLD` when its
script exits 0 on the repository and its `issues` field names no open issue. Otherwise the tags of
`.claude/skills/reg-rules/TAGS.json` apply as written.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->
<!-- END GENERATED INDEX -->
