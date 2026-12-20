---
name: blind-grading
description: Independent blind-grading protocol for new or revised rule books (rules, definitions, how-tos, prompts, and CEL/TS checks). Runs two complementary, fresh read-only subagents — a Cold-Reader Meaning Auditor (M1-M11) and an Oracle/Check-Fidelity Auditor (C1-C4) — with zero author leakage and a 2-round cap.
disable-model-invocation: true
---

# Blind-Grade a Rule Book

Use **two fresh, independent, read-only subagents** in parallel. Neither grader sees the author's reasoning, migration notes, commit history, or the other grader's report.

**Why two different roles**: Past reviews showed that two identical graders both drift toward code-fit and miss prose ambiguity, while a pure prose reviewer misses silent exit-0 oracle gaps. Split the two blind graders by role:

- **Grader A — Cold-Reader & Meaning Auditor** (reads *only* the book, cited definitions, real workspace JSON/data, and JSON Schema `$comment`s — **not** the TS validator code).
- **Grader B — Oracle & Check-Fidelity Auditor** (reads the book, `.cel` files, `.prompt.md` files, TS validators, and unit tests).

---

## 1. Zero-Leakage Grader Brief

Give each grader **only**:
- Target rule book path (`<core>/rules/<book>/` or `rules/<book>/`),
- `<core>/rules/RULE-BOOKS-PREAMBLE.md`,
- Its role-specific rubric below (Section 2A or 2B),
- Read-only constraint: **edit nothing; run no writing commands** (`generate`, `sync`, `bump`, `version apply`, `npm install`).

Do **not** include drafts, commit messages, "why we wrote it this way", or hints about known issues.

---

## 2A. Grader A Rubric — Cold-Reader & Meaning Audit (`M1`–`M11`)

Apply the **Cold-Reader Test** to every definition, rule, sub-rule, and how-to: a reader given *only* `./fhevm-npm-cli reg <ID>`, the cited IDs, and the real workspace data must be able to **(1)** decide whether any concrete instance holds or breaks, **(2)** know what action to take when it breaks, and **(3)** never confuse a term with another thing of the same name.

Check every entry against **`M1`–`M11`** (map real data + schema `$comment`s first, before concluding):

- **M1 Undefined special word**: a word used with a special meaning without a defining ID (test: could two careful readers take it two ways that change an action?).
- **M2 One word, two meanings**: same word names two things in one book or across books (e.g. manifest field vs CLI output line vs flag).
- **M3 Bare field name**: field named bare where its path matters (e.g. `reason` instead of `vendored[].reason`, `base` instead of `git.sync.base`).
- **M4 Hidden duty or exception**: a requirement, limit, or exception that exists only in a JSON Schema `$comment`/`description`, loader error, code comment, or README — not in any rule.
- **M5 Contradicted by real data**: check real `npm-manifest.json`, `versions.json`, and CLI output; every real value must fall under the definition/rule.
- **M6 Broken `## Test`**: tests something other than the term, or no command can run it.
- **M7 Misleading standalone `short`**: an agent reading *only* `short` would get the common case wrong.
- **M8 Broken citation chain**: an ID cited for a meaning it does not actually define.
- **M9 Lossy minimize cut**: a removed clause or example that a cold reader needs to act (refuse any minimize cut that fails the cold-reader test).
- **M10 Circular or empty definition**: defines a term using itself or an equally undefined term.
- **M11 Hollowed-out or self-canceling rule**: over-generalization or broad exceptions contradict or swallow the rule's core goal, turning it into a tautology or leaving the invariant effectively empty (e.g. *"all numbers must be positive, except negative numbers are accepted"*).

Also check **Repo-Agnosticism** *(for books under `<core>/rules/`)*: no hardcoded host-repo package names or paths — cite manifest sections (`npm-manifest.json#<section>`) and defined kinds (`TOPOD-*`).

---

## 2B. Grader B Rubric — Oracle & Check-Fidelity Audit (`C1`–`C4`)

Check every sub-rule against its `.cel`, `.prompt.md`, TS validator, and tests:

- **C1 Rule ↔ Check drift**: the check silently misses cases the rule forbids (false negative) or rejects cases the rule allows (false positive).
- **C2 Dishonest exit 0**: an unchecked or partially checked sub-rule silently returns `holds` (exit 0) instead of `undecided` (exit 2) with a `"prompt"` or `"report"` item, or a human-only decision fails to emit `action: "stop"` (`personDecides: true`).
- **C3 Unguarded optional CEL facts**: a `.cel` rule reads optional manifest or plugin fields (see `<core>/engine/base/checks/cel-facts.ts`) without `has(...)` guards, breaking minimal/2nd-repo workspaces.
- **C4 Missing mutant test or broken how-to link**: a sub-rule has no failing mutant test proving the oracle catches it, or a `"fix"` item links no/wrong how-to (`<PREFIX>H-<NN>`). Also check public-text hygiene: zero rule IDs leaked into public-facing `README.md`, `docs/`, or published `pkg/` files.

---

## 3. Required Output Format (Both Graders)

Every finding **must** include:
1. Severity (`FAIL` = wrong action or silent false negative/positive; `MINOR` = clarity/polish),
2. Entry ID + defect class (`M1`–`M11` or `C1`–`C4`),
3. Quoted offending text or code,
4. Concrete evidence (`file:line`, real data value, or counterexample),
5. Proposed replacement text or concrete fix (citing by ID, never restating).

End with: overall verdict (`PASS` / `NEEDS FIXES`) and counts by severity and class.

---

## 4. Synthesize, Remediate & Stop Rule (Max 2 Rounds)

1. **Merge both reports**:
   - Fix all `FAIL` findings first (especially anything flagged by both graders).
   - Verify single-grader findings against the actual files/checks; ignore hallucinations.
   - Turn genuine out-of-scope check gaps into honest `TODO` issues in `<book>/issues/` (with `Gap` / `Fix` / `Affects`) rather than weakening the rule prose.
2. **Regenerate & verify**:
   ```sh
   node <core>/skills/reg/generate-index.mjs <book>/<kind>
   ./fhevm-npm-cli check --rule <RULE-ID> --root . --json
   ./fhevm-npm-cli check cel --root .
   # Also run `make check-rules` if the host repository defines it.
   ```
3. **Cap at 2 rounds**: if Round 1 had any `FAIL`, run one targeted Round 2 confirmation on the changed entries only, then stop. Do not iterate endlessly on `MINOR` wording preferences.
