---
kind: rules
prefix: TOPO
groups:
  Manifest: Read these rules before you add, remove or move a package, or change `npm-manifest.json` or its schema.
  Packages: Read these rules before you change the kind, the membership, the name or the owner of a package.
  Validators: Read these rules before you change how a check finds a path, or the order of the checks in the gate.
---

# Topology rules

Which packages the workspace holds, how `npm-manifest.json` records them, how they install, and which package owns
which. The terms are in [definitions/](../definitions/README.md), `TOPOD-<NN>`.

## Rule tags until `make ci` runs these checks

No make target runs the checks of this book yet: `./fhevm-npm-cli check --rule` does not exist, and the scripts in
[checks/](../checks/) run by hand. That gap holds for every rule, so the rule tag leaves it out. A rule is `HOLD` when
the script named in its `## Check` exits 0 on the repository and its `issues` field names no open issue. Otherwise the
tags of `.claude/skills/reg-rules/TAGS.json` apply as written.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->
<!-- END GENERATED INDEX -->
