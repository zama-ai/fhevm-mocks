---
name: cli-help-audit
description: Blind, agentic audit of CLI `--help` text for the repo-rules engine (<core>). Verifies that a fresh agent with zero prior knowledge and without reading source code can understand and safely invoke every command from `commands` and `--help` alone. Use whenever adding a new CLI command or editing `--help` text.
disable-model-invocation: true
---

# Blind CLI `--help` Audit

Run this skill as a **blind, independent reviewer** (ideally in a fresh conversation/subagent) whenever a new CLI command is added or existing `--help` text is edited, or periodically across the full command catalog.

Let `<cli>` be the repository's launcher (for example `./fhevm-npm-cli`, or `node <core>/fhevm-npm.ts` when running `<core>` directly).

## Rules

- Do **not** read `<core>/engine/cli-options.ts`, command implementation files, or `npm-manifest.json` while auditing. Act strictly as a fresh agent seeing only `<cli> commands`, `<cli> <command> --help`, and `<cli> reg`.
- Do **not** modify any files during the audit.
- **Scope**: audit either all commands listed by `<cli> commands --json`, or the specific command(s) named by the requester.

## Procedure

1. Run `<cli> commands --json` to obtain the command list (with `path` and `owner`).
2. For each command in scope, run `<cli> <path> --help` and verify both:
   - it exits `0`;
   - the `Usage:` line of the output holds the full `<path>` right after the program name (for `check cel`: `Usage: fhevm-npm check cel ...`).

   Pass each word of `<path>` as its own argument: `<cli> check cel --help`, never `<cli> "check cel" --help`. A path passed as one argument is an unknown command: the CLI prints the root help and still exits `0`, so the exit code alone proves nothing. In zsh, an unquoted `$path` variable is not split into words: use `${=path}` or an array. When the `Usage:` line does not hold the path, the help of that command was not read: fix the call and run it again before step 3.

3. Evaluate every command's rendered `--help` against this 6-point checklist:
   - **C1 — Resolvable references**: Every rule or definition ID cited in `--help` (for example `VERSD-01`, `DISTD-06`) must exist in `<cli> reg --exists <ID>`. Flag any dead or non-`reg` document references (for example `MODEL 10`).
   - **C2 — No unexplained jargon**: Every domain-specific term (for example `central`, `face`, `render`, `generation`, `two-way`, `owned value`, `pinned copy`, `installation root`, `holder`, or external tool acronyms) must either be explained inline in ≤ 10 words **or** cite a valid `reg` definition ID.
   - **C3 — Output and sub-action clarity**: If a command prints structured table columns, `--json`, or accepts named steps/modes (such as `<step>` choices), every non-obvious column, JSON field, enum value, or step must be explained in `--help`.
   - **C4 — Valid-value sources, required options, and option hygiene**: Every `<arg>` and `--option <val>` must state the expected format or which command lists valid values (for example `from 'version list'`). Flag required options or mutually-exclusive / one-of option combinations that `--help` does not state, any option that does not apply to that command (leaked sibling options), any flag mentioned in prose that is absent from the command's own options (without saying `global`), and any usage-error exit code that contradicts the `Exit codes:` footer.
   - **C5 — Side effects and prerequisites**: Flag missing hints for network access, credentials/tokens, RPC/env vars, external binaries, interactive prompts, or build/clean-tree prerequisites. Flag any `check *` command missing an `Enforces the rules:` line.
   - **C6 — Core portability**: For commands with `owner: "core"`, flag any host-repository paths, package names, repo slugs, or host-only config filenames in `--help`.

## Output Format

1. **Summary counts**: `Total audited`, `CLEAR`, `NEEDS_CLARIFICATION`, `Non-zero --help exits`, `Usage-line mismatches` (must be `0` in a final report).
2. **Findings table** (one row per `NEEDS_CLARIFICATION` command):
   `| Command | Owner | Failed checks (C1–C6) | Concrete gap | Suggested 1-line fix |`
3. **Clear commands list**: compact list of commands that passed all 6 checks.
4. **Systemic patterns**: any gap appearing across 3+ commands, with a single structural fix.
