---
id: TOPOR-02
tag: GAP
group: Manifest
short: The workspace manifest validates against its JSON Schema, each path field of the schema takes one of four path patterns by `$ref`, the loader accepts the same values, the manifest's values match them, the schema states every loader check it can express, and the manifest loads.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - TOPOI-06
---

## Rule

Terms: TOPOD-03 workspace manifest.

The schema of the workspace manifest is `{param:root}/fhevm-npm/schemas/npm-manifest.schema.json`, its loader
`fhevm-npm/manifest.ts`. The four path patterns are the schema's `$defs` `packageKey`, `prefixedRelativePath`,
`unprefixedRelativePath` and `filename`. A path field is a field whose value, or whose keys, name a file or a folder;
`vendored[].rewrites[].from` and `vendored[].rewrites[].to` are import strings, not path fields.

**TOPOR-02.1** The workspace manifest names its schema in `$schema` and validates against it.

**TOPOR-02.2** Each path field of the schema takes its pattern by `$ref` to one of the four path patterns, through
`propertyNames` for keys, never by a pattern of its own. A field may add a further pattern beside the `$ref`.

**TOPOR-02.3** The loader accepts, for each path field, exactly the values that the schema accepts, as far as the form
goes.

**TOPOR-02.4** Every value of a path field in the workspace manifest matches its pattern.

**TOPOR-02.5** The schema states every loader check that JSON Schema can express: which fields an entry may or must
carry given its kind and other fields, the pattern of each other value, and least counts.

**TOPOR-02.6** The workspace manifest loads: it meets the loader checks that JSON Schema cannot express.

## Check

Script: `./fhevm-npm-cli check --rule TOPOR-02 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: TOPOR-02 holds. Exit 1: findings. Exit 2: not decided.

Agent: until that command exists, run `node --experimental-strip-types --no-warnings
rules/topology/checks/TOPOR-02.check.mjs {param:root} .` from the validator's repository. Each line is one finding,
under the rule ID it starts with, which may be another rule's. Exit 2: not decided, the reason on stderr; the lines
printed are still findings. It probes each field on one entry of each kind that holds it, and finds TOPOR-02.5 and
TOPOR-02.6 only where the manifest breaks them. Report each finding once, under its rule ID.
