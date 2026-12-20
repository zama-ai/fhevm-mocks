---
name: reg-facts
description: How to write, verify, review, or retire a fact — one observed statement (or structured JSON dataset) that a definition, rule, or example relies on — with its certainty (verifiable, certain, or uncertain), source, and verification command. Use together with the `reg` skill whenever an entry needs a version, date, block number, address history, size, path, or status that can change or be checked, or for /reg-facts.
disable-model-invocation: true
---

# Record a fact

Facts live in registry folders of the kind `facts` (such as `rules/<area>/facts/` or `<core>/rules/<area>/facts/`). Read the `reg` skill (`../reg/SKILL.md`) together with this one.

This folder holds the settings of the kind:

- `KIND.json`: the letter `F`, `maxLines: 20`, and the fields `title`, `short` (`maxWords: 30`), `certainty`, `source`, optional `data`, `verify`, `expect`, `approved-by`, `review-by`, `verified`, and `evidence`
- `TAGS.json`: the fact tags (`CURRENT`, `STALE`, `RETIRED`) and their meanings

Apply `unslop` and `technical-writing` (if available) to every fact you write.

## Keep facts out of definitions and rules

A fact says what is true of something at a point in time: a version, date, block number, contract upgrade history, size, path, status, or dependency. A definition or rule that embeds facts goes stale and duplicates values. Link to the fact by ID instead of copying it.

Write a fact **only when something relies on it** (a definition, rule, check, or example). Otherwise link directly to its upstream source.

## Give each fact its certainty

| Certainty | Meaning | Required fields | Who can change it |
|---|---|---|---|
| `verifiable` | A read-only command prints the value. Running it proves the fact. | `verify`, `expect` | Anyone, after running the command |
| `certain` | No command can prove it, but it comes from an authority (decision, contract, spec, or owner). | `approved-by` | Only with review and approval from a person in `approved-by` |
| `uncertain` | Neither — inferred, reported, or read once, and may be wrong. | `review-by` | Anyone, after checking its source |

Choose the highest certainty that holds:
1. Prefer `verifiable` whenever a read-only command can prove the value (pin the version/ref in the command).
2. Use `certain` only when no command can exist — never to avoid writing a command. An agent never changes or retires a `certain` fact on its own; it proposes the change and waits for approval from a GitHub login in `approved-by` (enforce with `CODEOWNERS` where used).
3. Use `uncertain` when unsure, setting `review-by` (`YYYY-MM-DD`, default 90 days after `verified`). After `review-by`, treat the fact as `STALE` even if its tag still says `CURRENT`.

A rule or definition relies **only** on `verifiable` or `certain` facts (never `uncertain`). An example may cite an `uncertain` fact if it explicitly notes that it is uncertain.

## Fill the fields

```markdown
---
id: VF-01
tag: CURRENT
title: '@acme/app 2.1.0 pins @acme/core'
short: '@acme/app 2.1.0 depends on @acme/core 1.4.0 exactly, not on a range.'
certainty: verifiable
source: https://www.npmjs.com/package/@acme/app/v/2.1.0
verify: npm view @acme/app@2.1.0 dependencies.@acme/core
expect: 1.4.0
verified: '2026-11-27'
---
```

- `title`: short, unique name (no two live facts in a book share a title).
- `short`: one sentence ending with a period (max 30 words). Name the version or date the statement depends on so it reads true on its own.
- `certainty`: `verifiable`, `certain`, or `uncertain`.
- `source`: authoritative origin (URL, file path, on-chain method, decision, or reporter).
- `data`: optional repo-relative path to a structured JSON/data file (e.g. `reference/host-contracts-history.json`) when the dataset is too large or machine-consumed to live inline.
- `verify` & `expect`: only for `verifiable`. The read-only command and its exact trimmed output.
- `approved-by`: only for `certain`. GitHub logins of approvers.
- `review-by`: only for `uncertain`. Review deadline as `YYYY-MM-DD`.
- `verified`: date the statement was last checked against its source (`YYYY-MM-DD`).
- `evidence`: only with `tag: STALE`. One line per mismatch: `` `<command>` now returns `<output>`. Fix: <the fix>. `` or `Passed its review date, <date>. Fix: check <source>.`

Body text is optional (max 20 lines): use it to note why entries rely on the fact or any measurement limits.

## Write the `verify` command

- **Read-only only**: `npm view <pkg>@<ver> <field>`, `gh api <path>` (without `-X`/`--method`/`-f`/`-F`/`--input`), `git ls-remote <url>`, `git ls-tree` on a named ref, or a repo-local read-only CLI check command (such as `./fhevm-npm-cli ...`).
- **One command**: no `;`, `|`, `&`, `$`, `>`, `<`, or backtick.
- **One value, pinned**: ask for the exact field and pin versions/refs when possible.
- `generate-index.mjs` never executes `verify` (unlike `checked-by`, it proves a value, not check ownership).

## Verify, link, and retire

- **Verify before relying**: run `verify` (after checking it is read-only) and compare trimmed output to `expect`; update `verified` on match, or set `tag: STALE` + `evidence` on mismatch. For `certain`, propose changes to `approved-by`. For `uncertain`, re-check `source` and advance `verified` + `review-by` (or set `STALE` past `review-by`).
- **Propagate `STALE`**: when a fact goes `STALE`, search the repo for its ID (`grep -rl '<ID>' <folders>`) and mark affected rules `STALE` and fix affected definitions/examples.
- **Link one-way**: entries link to the fact (`[VF-01](...)`); the fact does not list dependents.
- **Retire**: follow `../reg/SKILL.md` (retiring a `certain` fact requires `approved-by` approval) and update or remove links from dependent entries.
