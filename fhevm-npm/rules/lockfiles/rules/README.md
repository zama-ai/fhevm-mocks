---
kind: rules
prefix: LOCK
groups:
  Lockfiles: Read these rules before you add, regenerate or edit a lockfile, or install a tree.
---

# Lockfiles rules

Which lockfiles exist, what each holds, what a consumer lockfile resolves, whether an installed tree matches its
lockfile, and what safe-chain lets install. The terms are in [definitions/](../definitions/README.md), `LOCKD-<NN>`.

## Rule tags until `make ci` runs these checks

`./fhevm-npm-cli check --rule LOCKR-<NN> --root .` will decide each rule; until it does, the script its `## Check`
names. No make target and no CI job runs them yet. A rule is `HOLD` when that command exits 0 on the repository and
its `issues` field names no open issue. Otherwise the tags of `.claude/skills/reg-rules/TAGS.json` apply as written.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `LOCKR-`.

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

| Group                   | Description                                                                        | Rules | Full text                           |
| ----------------------- | ---------------------------------------------------------------------------------- | ----- | ----------------------------------- |
| [Lockfiles](#lockfiles) | Read these rules before you add, regenerate or edit a lockfile, or install a tree. | 5     | [lockfiles.md](groups/lockfiles.md) |

## Lockfiles

| ID                                       | Short rule                                                                                                                                                                                                           | Old number | Issues                       |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------- |
| [LOCKR-01](entries/LOCKR-01.md) `[GAP]`  | Among the manifest entries, exactly the installation roots, `standalone` entries and non-member registered consumers hold a committed `package-lock.json`; `npm install` never writes a consumer lockfile.           |            | LOCKI-02, LOCKI-03, LOCKI-04 |
| [LOCKR-02](entries/LOCKR-02.md) `[GAP]`  | Each committed lockfile is JSON with a `packages` map, has no node marked `"extraneous": true`, and resolves each downloaded node from `https://registry.npmjs.org/`.                                                |            | LOCKI-21                     |
| [LOCKR-03](entries/LOCKR-03.md) `[HOLD]` | In a consumer lockfile, each node of a published package of the workspace resolves by `file:` to that package's folder, the one the `package.json` depending on it names, never to a registry.                       |            |                              |
| [LOCKR-04](entries/LOCKR-04.md) `[GAP]`  | After an install, `node_modules` holds every node of the committed lockfile that fits this platform, and every Makefile install target checks it.                                                                    |            | LOCKI-14, LOCKI-16           |
| [LOCKR-05](entries/LOCKR-05.md) `[HOLD]` | No downloaded node of a committed lockfile is a LOCKD-04 supply-chain guard refusal, and the `Makefile` and workflows give the same exemption list; run the configured guard check before pushing a lockfile change. |            |                              |

<!-- END GENERATED INDEX -->
