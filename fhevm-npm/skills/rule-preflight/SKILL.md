---
name: rule-preflight
description: Pre-flight scan of fhevm-repo-rules-core and the host repository before adding or modifying a rule or check. Discovers all active registry kinds dynamically and identifies whether a requirement belongs in an existing core rule book (as a sub-rule or new rule) and which existing core schemas, CEL facts, or built-in checks can be reused or generalized.
disable-model-invocation: true
---

# Rule Pre-flight Lookup

Run this skill **before** creating any new rule, sub-rule, or check script (invoked from `reg-rules`).
Objective: continuously solidify `@zama-ai/fhevm-repo-rules-core` so repo-specific rules and scripts stay thin and build on general, battle-tested core features.

## Step 1 — Scan core and host inventories (deterministic commands)

Never guess what already exists and never hardcode a fixed list of registry kinds (new kinds such as `facts` are discovered dynamically):

1. **Discover all active registry kinds and entries** (core + host, layered automatically):
   ```sh
   ./fhevm-npm-cli reg --kinds
   ./fhevm-npm-cli reg --list
   ```
   To narrow by any discovered kind `<kind>`, run `./fhevm-npm-cli reg --list --kind <kind>` (or `./fhevm-npm-cli reg --list <AREA>`). Inspect candidate entries with `./fhevm-npm-cli reg <ID>` to check for existing defined terms, overlapping/conflicting rules, or an already-tracked issue.
2. **Inspect core verification primitives** (`<core>/` = `fhevm-npm/` or `fhevm-repo-rules-core/`):
   - JSON Schemas: `<core>/schemas/*.schema.json`
   - CEL rules, prompts & available facts: `<core>/rules/*/checks/*.cel`, `<core>/rules/*/checks/*.prompt.md`, and `<core>/engine/base/checks/cel-facts.ts`
   - Built-in TS checks, CLI helpers & plugins: `<core>/engine/base/checks/`, `<core>/engine/commands/`, `<core>/engine/plugins/`
3. **Inspect the host-repo layer**:
   - Repo-local books: `rules/`
   - Repo-local plugins & schemas: `repo-plugins/`, `fhevm-npm.config.ts` / `repo-rules.config.ts`

## Step 2 — Classify placement (3-way decision)

- **A. Core built-in rule or sub-rule** (`<core>/rules/<area>/`):
  Choose when the obligation applies to any repository using the stack (npm/TS/Foundry/FHEVM) with zero repo-specific names, paths, or assumptions.
  - Add a **sub-rule** only when refining an existing rule's exact obligation and scope.
  - Add a **new rule** in the matching existing core book when introducing a distinct obligation (so existing rule IDs never change meaning).
- **B. Repo-local rule backed by a core primitive** (`rules/<book>/` + reused or generalized core check):
  Choose when the obligation is repo-specific, but its checking mechanism (JSON Schema, CEL runner, `gitVisibleFiles`, `path-status`, plugin `schemas`/`checkCommands` hooks) can reuse or generalize core.
- **C. Repo-local rule + repo-local plugin check** (`rules/<book>/` + `repo-plugins/<repo>/`):
  Choose only when both the obligation and the check logic are genuinely repo-specific.

> **Anti-tautology guardrail**: never force a repo-specific requirement into Option A by abstracting away its concrete constraints until the rule becomes a tautology. If removing host-specific details leaves a vacuous statement with no concrete failing mutant, keep the rule in repo-local `rules/<book>/` (Option B or C).

## Step 3 — Present the Pre-flight Placement Brief and confirm

Before editing any file, present this concise brief to the user and confirm:
- **Existing overlap / conflicts / related issues**: `<IDs or none>`
- **Reusable definitions / facts**: `<IDs>`
- **Proposed placement**: `Option A` (core sub-rule/rule in `<book>`) | `Option B` (repo-local rule + core primitive) | `Option C` (repo-local)
- **Proposed verification tier & check**: `Schema` | `CEL` | `existing/generalized core TS check` | `script-backed prompt` | `repo-local plugin`
- **Follow-up gates**: if touching `<core>/`, run `core-portability-check`; before promoting to `HOLD`, run `blind-grading`.
