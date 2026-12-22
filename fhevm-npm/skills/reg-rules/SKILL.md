---
name: reg-rules
description: How to write, wire checks for, tag, review, or retire a rule in a rule book (standard params-form and legacy check/evidence-form), including core-first preflight placement, verification hierarchy, sub-rules, and public-text hygiene. Use together with the `reg` skill whenever you add, change, review, tag, or retire a rule, or for /reg-rules.
disable-model-invocation: true
---

# Write a rule

A rule book is a registry folder of the kind `rules`. The `reg` skill (`../reg/SKILL.md`) gives the layout of the folder, `generate-index.mjs`, groups, IDs, and the steps to add, change, and retire an entry. This skill gives what only rules have. Read both.

This folder holds the settings of the kind:

- `KIND.json`: the letter `R`, letter suffixes, and the fields of a rule (`params`-form and legacy `check`/`evidence`-form)
- `TAGS.json`: the rule tags and their meanings

Apply `unslop` and `technical-writing` (if available in your environment) to every rule you write, and follow `<core>/rules/RULE-BOOKS-PREAMBLE.md`.

## Check core books and built-in checks first

Before adding any new rule, sub-rule, or check script, **run `rule-preflight`** (`../rule-preflight/SKILL.md`) to scan both `@zama-ai/fhevm-repo-rules-core` and the host repository, and confirm with the user:

1. **Could this be a built-in rule or sub-rule in an existing core rule book?** Prefer strengthening core over adding a repo-local rule whenever the obligation is repo-agnostic.
2. **Could its check reuse or generalize an existing core built-in check** (JSON Schema, `check cel` facts, or an existing `fhevm-npm-cli` validator/helper)? Keep repo-local rules thin and declarative on top of core primitives.

Companion gates when finishing:

- **Touching `<core>/`**: run `core-portability-check` (`../core-portability-check/SKILL.md`) to verify zero host-repo leaks and that standalone + second-repo smoke tests pass.
- **Promoting a rule to `HOLD` or landing a non-trivial rule change**: run `blind-grading` (`../blind-grading/SKILL.md`) for an independent prose (M1–M11) and check-strength (C1–C4) review.

## Prefer machine-checkable and formally verified rules

Never rely on prose alone when a check is possible. Design every rule and sub-rule along this verification hierarchy (prefer the highest tier that fits without losing efficiency):

1. **Declarative & formal verification first**: built-in runners for **JSON Schemas** (structural invariants) and **CEL** expressions (cross-entry and manifest/metadata invariants — always prefer CEL over TypeScript when ordering or heavy I/O is not required); external formal tools (**CUE**, **TLA+ / ATL+**, **Lean**) when stateful, concurrent, irreversible, or mathematical invariants justify them.
2. **Deterministic scripts second**: TypeScript / CLI validators for filesystem, AST, git history, build-artifact, or network checks that declarative layers cannot express directly.
3. **Script-backed prompts (`.prompt.md` combining CLI/script execution with explicit agentic duties & process steps) third**: when semantic judgment is unavoidable, ground the prompt in deterministic scripts/CLI commands that gather exact facts or inventories first, paired with an explicit step-by-step process and pass/fail criteria. Always prefer this over pure agentic prose.
4. **Pure agentic prose or human stop (`personDecides`) last**: only when no script can gather the evidence or an owner decision is required — never silently pass an unchecked rule (emit `undecided` or `stop`).

## Fill the fields

### Standard (`params`-form) rules — default for all new and core books

All modern rule books (such as `TOPOR-*`, `LOCKR-*`, `PKGFR-*`, `VENDR-*`) use the `params`-form (`KIND.json` makes `title`, `check`, and `evidence` optional when `params` is set):

```markdown
---
id: XR-01
tag: HOLD
group: Workspace
short: One-sentence statement of the obligation that ends with a period.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - XI-01
---

## Rule

Terms: TOPOD-01 workspace root, XD-01 example term.

Scope: every package listed by `./fhevm-npm-cli list-packages --root {param:root}`.

**XR-01.1** First atomic, testable obligation.

**XR-01.2** Second atomic, testable obligation.

Not XR-01: adjacent obligations owned by another rule (cite by ID).
```

- `id`: `<PREFIX>R-<NN>` (the prefix declared in `<book>/rules/README.md`). Sub-rules are dot-numbered inside `## Rule` (`**XR-01.1**`, `**XR-01.2**`).
- `tag`: `HOLD` when `./fhevm-npm-cli check --rule <ID> --root . --json` has no findings and `issues` is empty; `GAP` when an open issue in `<book>/issues/` tracks a missing or partial check (or `STALE` / `VIOLATED` / `CONFLICT` per `TAGS.json`).
- `short`: the obligation in one sentence ending with a period.
- `params`: input parameters of the rule, referenced in prose as `{param:<name>}`.
- `issues`: optional list of open issue IDs affecting this rule, sorted by number (see `../reg-issues/SKILL.md`).

### Legacy (`check:` / `evidence:`) rules

Older books without `params` require `title`, `check` (`script | missing | impossible | ignored`), optional `checked-by` (with `check: script`, proved by `<checked-by> --rule-id <ID>` exiting 0), and `evidence` (required on every tag except `HOLD`, forbidden on `HOLD`). Letter suffixes (`XR-07a`, `XR-07b`) split legacy rules without renumbering.

## Wire the check and verify

1. **Write a failing mutant test first** proving the check catches a violation of each new sub-rule.
2. **Implement the check** at the highest fitting tier:
   - Schema: `<core>/schemas/*.schema.json` (or plugin schema).
   - CEL: `<book>/checks/<ID>.<N>.cel` (guard optional sections in `<core>/engine/base/checks/cel-facts.ts` with `has(...)`).
   - Script-backed prompt: `<book>/checks/<ID>.<N>.prompt.md` with `freshSubagent: true | false`.
   - TS decider: `<core>/engine/base/checks/` wired into `check-rule.ts` (or repo plugin `ruleDeciders`). If you also expose a dedicated CLI command used outside `check --rule`, ensure it passes `cli-help-contract.test.ts` and reference it in `<book>/README.md` (`## Look up` or `## Verify`).
3. **Regenerate indexes and verify**:
   ```sh
   node <core>/skills/reg/generate-index.mjs <book>/rules
   ./fhevm-npm-cli check --rule <ID> --root . --json
   ./fhevm-npm-cli check cel
   ```
4. **Run companion gates**: `core-portability-check` (if `<core>/` changed) and `blind-grading` (before `HOLD`).

## Write the text of a rule

- **Preserve a strong, falsifiable core goal (never hollow out or tautologize a rule)**: every rule must enforce a significant, concrete invariant that stays faithful to its original core principle and admits a failing mutant. Never dilute a rule into a tautology (e.g. _"every configured file matches its configuration"_) and never add exceptions that contradict or swallow the core goal (e.g. _"all numbers must be positive, except negative numbers are accepted"_ leaves no rule at all). If a proposed exception or generalization undermines the core goal, **stop and ask the owner** rather than hollowing out the rule.
- **Keep the obligation exact**: state what must hold, its exact scope, every narrow justified exception, and the reason behind any "never". Cite defined terms by ID (never restate a definition).
- **Size to what the reader needs**: a few crisp sentences for simple rules, or structured `## Rule` paragraphs for multi-sub-rule entries.
- **Keep defects out of rule prose**: track missing/loose checks in `<book>/issues/` (or legacy `evidence:`), never inline in the rule text.
- **Make ❌ examples targeted**: show the exact mistake _this_ rule prevents, not a nearby rule's mistake.
- **Spell out intentional-failure rules**: when a check fails on purpose, say what stays red, what fixes it, and what must never be added to make it pass, with the reason.
- **Review non-trivial rewrites**: use `blind-grading` (`../blind-grading/SKILL.md`) to verify prose meaning (M1–M11) and check fidelity (C1–C4) with fresh graders.

## Retire a rule

Follow "Retire an entry" in `../reg/SKILL.md`. A rule merged into another has `short: Merged into <ID>.` (and the same line as a quote `> Merged into <ID>.`). Keep `old` if present so old citations still resolve.

## Keep rules out of public text

Public-facing files (`README.md`, `docs/`, published `pkg/` sources) must **never** cite rule IDs. Internal files (engine source, tests, CI workflows, rule books, commit messages, PRs) may cite rules by ID.
