---
name: reg-howtos
description: How to write, test, or retire a how-to in a rule book: the steps of one task, the sub-rules it fixes, and what stays in the rule. Use together with the `reg` skill, which holds the layout, the script, and the steps, whenever you add or change a how-to, move a procedure out of a rule or a README, or for /reg-howtos.
disable-model-invocation: true
---

# Write a how-to

How-tos live in a registry folder of the kind `howtos`, `rules/<area>/howtos/`, beside the book's `definitions/`,
`rules/` and `issues/`. The `reg` skill, in `.claude/skills/reg/SKILL.md`, gives the layout of the folder, the script,
the checks, groups, IDs, and the steps to add, change, and retire an entry. This skill gives what only how-tos have.
Read both.

This folder holds the settings of the kind:

- `KIND.json`: the letter `H`, and the fields `title`, `short`, and `fixes`
- `TAGS.json`: the how-to tags and their meanings

Agents are the only readers of a how-to. Write for an agent that has read the rule-book preamble and nothing else.

## A rule or a how-to

- A rule says what must hold. A how-to says how to reach it: the steps of one task.
- A text that starts with "To <do something>:", "After <something>:" or "When <something> fails:" is a how-to. Move
  it out of the rule, or out of the README, into a how-to.
- A "never" or an "only" is a constraint: it belongs in a sub-rule, not in a how-to. When no sub-rule states it yet,
  open an issue on the rule; the how-to cites the sub-rule or the issue.

## The entry

```markdown
---
id: VERSH-01
tag: DRAFT
title: Change a version
short: When a published package needs a new version, change its central version and every derived version with it.
fixes:
  - VERSR-02.1
  - VERSR-02.2
---

1. Edit the value of the package in `versions.json` (VERSD-01). Leave every derived version as it is (VERSR-02).
2. Run `./fhevm-npm-cli version apply`, with that one unstaged edit. It fails: restore every file but `versions.json`
   with `git restore <path>`, fix what its output names, and run it again.
3. Run `./fhevm-npm-cli sync hh-v2-constants` (VERSR-02.5).
```

- `title`: the task, as a verb and its object, as in "Change a version". Two live how-tos never share a title.
- `short`: the situation the how-to is for, and what it reaches, one sentence that ends with a period, as in "When a
  copy was edited by mistake, restore it from its source." Several how-tos can fix one sub-rule, as undoing an edit
  of a copy and moving its pin both fix a digest that differs: the agent picks one by its `short`, so each `short`
  says when it applies and differs from the others.
- `fixes`: optional. The sub-rule IDs, never rule IDs, whose break the how-to fixes, sorted. Each names a live
  sub-rule. The check lists every how-to that names a sub-rule in the `howtos` of the "fix" item of a finding under
  it, as alternatives. A how-to for a task that fixes no finding, such as adding a package, has no `fixes`.
- The tag is `DRAFT` when you write or change the steps. It becomes `TESTED` only after an agent ran every step end to
  end on a clean tree and the check of each rule in `fixes` held after.

## The steps

- One numbered list, in the order the agent runs it. One step is one CLI command, or one edit of one named file or
  field.
- Name `./fhevm-npm-cli` commands only. No shell pipe, no `jq`, no script, no `git` command but `git restore`: when a
  step needs logic, it needs a command first. Open an issue for it.
- Cite definitions and sub-rules by ID. Never restate them.
- When a step can fail, say what the agent does then: the next thing to try, or "stop and report".
- No checking step at the end: the preamble says when to run the checks.

## Retire a how-to

Retire it as the `reg` skill says: the tag `RETIRED`, the short "No longer used.", or "Merged into <ID>." when another
how-to replaces it, and the same line as the only text, as a quote: `> No longer used.` Remove its sub-rules from
`fixes` first, or move them to the how-to that replaces it.
