---
name: reg-issues
description: How to open, track, and close an issue on the rules and definitions, and how to mark the rules and definitions it affects with their `issues` field. Use together with the `reg` skill, which holds the layout, the script, and the steps, whenever you find a problem in a rule or a definition that you cannot fix now, close or answer an issue, or for /reg-issues.
disable-model-invocation: true
---

# Track an issue

Issues live in a registry folder of the kind `issues`, either repo-local (`rules/__issues__/`, `rules/<book>/issues/`) or inside the core rule-books folder (`fhevm-npm/rules/<book>/issues/`). The `reg` skill, in `fhevm-npm/skills/reg/SKILL.md` (symlinked at `.claude/skills/reg/SKILL.md`), gives the layout of the folder, the script, the checks, groups, IDs, and the steps to add, change, and retire an entry. This skill gives what only issues have. Read both.

This folder holds the settings of the kind:

- `KIND.json`: the letter `I`, `"allowDeleteRetired": true`, and the fields `title`, `severity`, `short`, and `old`
- `TAGS.json`: the issue tags and their meanings

Apply the `unslop` and `technical-writing` skills to every issue you write.

## Open an issue

Open an issue for a problem in a rule or a definition that you cannot fix now: a decision that only the owner can make, a cleanup left for later, or a change to the code.

```markdown
---
id: I-12
tag: QUESTION
group: Decisions
severity: medium
title: Three ESLint layers or four parts
short: The short rule of NR-46 says "three layers", and its text lists four parts.
old: N4
---

Decide which is right, then align the title, the short rule, and the text.

Affects [NR-46](../../fhevm-npm/rules/entries/NR-46.md).
```

- `title`: the name of the issue, short. Two live issues never share a title.
- `severity`: required on every live (`TODO` / `QUESTION`) issue, omitted on `RETIRED` issues. One of:
  - `critical`: silent publish/release corruption, security or credential leak, data loss, or broken consumer/mainnet deployment that passes checks undetected.
  - `high`: a check misses a real violation in this repo, lets broken code/dependencies/frozen-generation edits slip through CI, or blocks a core workflow.
  - `medium`: a real edge-case gap, portability bug (e.g. nested workspace root), misleading undecided/error reporting, or an open owner decision with meaningful impact.
  - `low`: formalism hygiene, prose/test-citation cleanup, minor UX/message polish, or defense-in-depth where current repo state is already clean.
- `short`: the problem, one sentence that ends with a period.
- `old`: optional. The number the issue had in an earlier list, as in `T55` or `Q1`.
- The tag is `QUESTION` when the owner must decide, with each answer and what it changes. It is `TODO` when the work is known, with what is left to do.
- The group is `Decisions`, `Cleanup`, or `Code`, as the `README.md` of the folder describes.
- The text ends with "Affects", followed by a link to each rule or definition that the issue affects.

## Mark what the issue affects

Add the ID of the issue to the `issues` field of each rule or definition it affects, sorted by number:

```yaml
issues:
  - I-12
```

The field and the "Affects" line of the issue must name the same entries. The script checks neither, so compare them by hand.

An issue that affects no entry, such as a question about the skills, has no "Affects" line.

## Close and prune an issue

1. Apply the decision or do the work.
2. Remove the ID of the issue from the `issues` field of every entry it affects. Delete the field when it becomes empty.
3. Retire the issue, as the `reg` skill says: the tag `RETIRED`, the short "No longer used.", or "Merged into <ID>." when another issue replaces it, and the same line as the only text, as a quote: `> No longer used.`
4. Run the script on the folder of the issues and on the folder of every entry you changed.
5. **Optional — delete retired issues from disk**: because `reg-issues/KIND.json` sets `"allowDeleteRetired": true`, you can prune retired issue files with:
   ```sh
   node fhevm-npm/skills/reg/generate-index.mjs --prune-retired <issues folder>
   ```
   This deletes all `tag: RETIRED` files under `entries/`, records or advances `next-id: <N>` in `README.md` front matter so deleted IDs can never be reused, and regenerates `README.md` and `groups/*`. When adding a new issue to a folder that declares `next-id: <N>`, assign ID `<PREFIX>I-<N>` and bump `next-id` to `<N + 1>`.
