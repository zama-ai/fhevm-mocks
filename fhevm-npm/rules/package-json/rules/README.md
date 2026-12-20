---
kind: rules
prefix: PKGF
groups:
  package.json fields: Read these rules before you add or edit a field of a package.json that npm-manifest.json lists.
---

# package.json fields rules

What a listed package.json must hold: entry points that exist, its module formats, the fields its kind requires or
excludes, the order of its keys, and its Node engine. The terms are in [definitions/](../definitions/README.md),
`PKGFD-<NN>`.

## Rule tags until `make ci` runs these checks

`./fhevm-npm-cli check --rule PKGFR-<NN> --root .` decides each rule. No make target and no CI job runs it yet. A rule
is `HOLD` when that command exits 0 on the repository and its `issues` field names no open issue. Otherwise the tags of
`.claude/skills/reg-rules/TAGS.json` apply as written.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `PKGFR-`.

| Rule tag     | Meaning                                                                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[HOLD]`     | The text is accurate, and the code follows it. Nothing needs a fix.                                                                                                                   |
| `[STALE]`    | The rule is still wanted, but its text names files, symbols, commands, or versions that changed, or it relies on a definition or fact that went stale. The fix goes to the rule text. |
| `[RETIRED]`  | The rule is withdrawn: what it governs no longer exists, or another rule replaces it. Delete the rule text and keep the ID.                                                           |
| `[VIOLATED]` | The text is accurate and still wanted, but the code does not follow it. The fix goes to the code.                                                                                     |
| `[CONFLICT]` | The rule contradicts or repeats another rule. The fix is a decision, then one rule changes or merges.                                                                                 |
| `[GAP]`      | The rule is wanted and the repository follows it today, but no check, or only a weaker check, enforces it. The fix goes to the check.                                                 |

To read the full text of every live rule on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                                      | Description                                                                                     | Rules | Full text                                             |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- | ----- | ----------------------------------------------------- |
| [package.json fields](#packagejson-fields) | Read these rules before you add or edit a field of a package.json that npm-manifest.json lists. | 5     | [packagejson-fields.md](groups/packagejson-fields.md) |

## package.json fields

| ID                                       | Short rule                                                                                                                                                                                                                                                                                                                                                                                                            | Old number | Issues                                           |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------ |
| [PKGFR-01](entries/PKGFR-01.md) `[GAP]`  | After `make compile`, the target of every entry point of each package.json listed by PKGFD-01 exists, starts with `./` and stays inside its folder; a wildcard target needs its folder; an exact `exports`, `types` or `typings` target is a file.                                                                                                                                                                    |            | PKGFI-03, PKGFI-04                               |
| [PKGFR-02](entries/PKGFR-02.md) `[GAP]`  | Each package.json listed by PKGFD-01 sets `package.json#type` to `module` or `commonjs` (`commonjs` for a key in a `consumerTests.cjs` array, `module` for one in `consumerTests.esm`); `packages.<key>.type` equals its declared module formats; after `make compile`, Node loads each exact JavaScript target of `main`, `module` and `exports` in the format declared for it; `packages.<key>.browser` is `false`. |            | PKGFI-04, PKGFI-05, PKGFI-07, PKGFI-08, PKGFI-10 |
| [PKGFR-03](entries/PKGFR-03.md) `[GAP]`  | Each package.json listed by PKGFD-01 has every top-level field that `npm-manifest.json#packageJson.<kind>.required` names for the `kind` of its key, and none that `….excluded` names (`license` of a published package: NR-53); every kind has its pair.                                                                                                                                                             |            |                                                  |
| [PKGFR-04](entries/PKGFR-04.md) `[HOLD]` | The top-level keys of each package.json listed by PKGFD-01 follow `npm-manifest.json#packageJson.fieldOrder`, then the rest by `localeCompare`; `scripts` keys in code-unit order; no top-level `//` key.                                                                                                                                                                                                             |            |                                                  |
| [PKGFR-05](entries/PKGFR-05.md) `[GAP]`  | A package.json listed by PKGFD-01 that declares `@types/node` sets `engines.node` to `>=` then `<N>`, `<N>.<M>` or `<N>.<M>.<P>` (digits), and each `@types/node` spec has the major `<N>`.                                                                                                                                                                                                                           |            | PKGFI-04                                         |

<!-- END GENERATED INDEX -->
