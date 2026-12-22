---
name: core-portability-check
description: Repo-agnostic boundary audit for changes inside fhevm-repo-rules-core (<core>/). Verifies no host-repo terms, paths, or plugin imports leaked into core (engine, schemas, rules, or skills), CEL rules guard optional manifest sections with has(...), and standalone extraction + second-repo smoke tests pass.
disable-model-invocation: true
---

# Core Portability Check

Run this skill whenever you add or edit a rule, CEL expression, JSON Schema, skill, or TypeScript module inside `<core>/` (where `<core>` is the mounted core directory, e.g. `fhevm-npm` or `fhevm-repo-rules-core`).

## Step 1 — Run deterministic boundary checks

```sh
# 1. Standalone type-check (core must compile with zero host-repo imports)
npm --prefix <core> exec tsc -- --noEmit -p <core>/tsconfig.json

# 2. Plugin architecture, CLI help contract, & synthetic second-repo extraction smoke tests
node --test <core>/engine/test/plugin-architecture.test.ts <core>/engine/test/cli-help-contract.test.ts <core>/engine/test/second-repo-smoke.test.ts

# 3. CEL + registry integrity (run `make check-rules` too if the host defines it)
./fhevm-npm-cli check cel
```

## Step 2 — Audit the diff for host-repo leaks

Inspect your diff under `<core>/` (`engine/`, `schemas/`, `rules/`, **and `skills/`**) and verify every item:

1. **No host-specific concepts in core**: no host repository names, host-only package names or paths, deployment directories, or host-plugin concepts inside `<core>/engine/` (including new core CLI command descriptions/examples), `<core>/schemas/`, `<core>/rules/`, or `<core>/skills/`. (Host-specific config, rules, and checks belong in `rules/` and `repo-plugins/<repo>/`.)
2. **Optional manifest sections guarded in CEL**: every `.cel` expression reading optional manifest or plugin fields (see `<core>/engine/base/checks/cel-facts.ts` for the source of truth) guards with `has(...)` so a minimal repository without those sections evaluates cleanly.
3. **Mount-path agnostic**: engine code derives the core folder name from `toolRoot` (`basename`), never hardcoding a host mount path.
4. **Kind-agnostic**: registry code and skills never hardcode a closed list of kinds where a new kind (such as `facts`) should be discovered dynamically from `reg-<kind>/KIND.json` via `./fhevm-npm-cli reg --kinds`.
5. **No vacuous generalization (anti-tautology)**: stripping host-specific details from a core rule must never dilute it into a tautology. Every core sub-rule must stay concrete and falsifiable (with a failing mutant); if it cannot without host-specific details, move the rule to repo-local `rules/` instead of weakening it.

## Result

Report **PASS** (all commands green, zero leaks) or list each concrete leak with file and line before committing.
