---
freshSubagent: false
---

Audit `TOPOR-02.2` non-path string fields using the deterministic CLI output:

1. Run `./fhevm-npm-cli list-path-fields`.
2. Inspect every line ending in `: not a path`.
3. For each such schema pointer, check its `description` in `fhevm-npm/schemas/npm-manifest.schema.json`.
4. Report a finding if any `not a path` field actually names a file or a folder (it must be moved to a TOPOD-17 path
   pattern `$ref` and added to `FIELD_FORM` in `fhevm-npm/engine/base/checks/path-forms.ts`).
5. Pass if every `not a path` field genuinely holds non-path data (identifiers, URLs, SemVer strings, commands, prose,
   etc.).
