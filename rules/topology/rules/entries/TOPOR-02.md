---
id: TOPOR-02
tag: GAP
group: Manifest
short: The workspace manifest validates against its JSON Schema, each path field of the schema takes its path pattern by `$ref`, the loader accepts the same values, the manifest's values match them, the schema states every loader check it can express, and the manifest loads.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - TOPOI-03
  - TOPOI-20
  - TOPOI-21
---

## Rule

Terms: TOPOD-03 workspace manifest, TOPOD-16 path field, TOPOD-17 path pattern.

Scope: the workspace manifest, its schema `{param:root}/fhevm-npm/schemas/npm-manifest.schema.json` and its loader
`fhevm-npm/manifest.ts`.

**TOPOR-02.1** The workspace manifest names its schema in `$schema` and validates against it.

**TOPOR-02.2** Each path field of the schema takes its path pattern by `$ref`, through `propertyNames` for keys, never
by a pattern of its own. A field may add a further pattern beside the `$ref`.

**TOPOR-02.3** The loader accepts, for each path field, exactly the values that the schema accepts, as far as the form
goes.

**TOPOR-02.4** Every value of a path field in the workspace manifest matches its path pattern.

**TOPOR-02.5** The schema states every loader check that JSON Schema can express: which fields an entry may or must
carry given its kind and other fields, the pattern of each other value, and least counts.

**TOPOR-02.6** The workspace manifest loads: it meets the loader checks that JSON Schema cannot express.

## Check

Script: `./fhevm-npm-cli check --rule TOPOR-02 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with.

Exit 0: no finding on TOPOR-02.1 to TOPOR-02.6 as the check reads them. Holes:

- TOPOR-02.2: a string field that the check counts as not a path is not judged (TOPOI-20).
- TOPOR-02.3 and TOPOR-02.4: not fully decided (TOPOI-21).
- The `docs.products` fields count only once the schema defines `docs` (TOPOI-03).
- TOPOR-02.5 and TOPOR-02.6 are found only where the manifest breaks them.
- A schema or loader rejection that another rule owns is left out here, as that rule's.

Exit 1: findings. Exit 2: not decided.
