---
name: reg
description: How to keep a registry folder (README.md index, entries/, groups/) for any kind of entry (definitions, rules, issues, how-tos, facts, etc.): IDs, tags, groups, front matter, prose discipline, and the generate-index.mjs script. Use together with the sibling reg-<kind> skill whenever you add, change, rename, group, or retire an entry, start or convert a registry folder, or add a new kind.
disable-model-invocation: true
---

# Keep a registry

A registry folder holds one kind of entry with a uniform layout:

```
<registry folder>/
  README.md     front matter + hand-written intro, and generated index between two markers
  entries/      one file per entry, named <ID>.md (front matter = source of truth; only .md and hidden files allowed)
  groups/       generated: one page per declared group, plus all.md (every live entry)
```

Each kind lives in a sibling skill folder `<core>/skills/reg-<kind>/` containing `KIND.json` (ID letter, fields, index columns), `TAGS.json` (tags and meanings), and `SKILL.md` (kind-specific rules). Read both this skill and `reg-<kind>/SKILL.md`. Apply `unslop` and `technical-writing` (if available) to every entry.

## Run `generate-index.mjs` (never edit generated output)

Never hand-edit the generated index in `README.md` or any file under `groups/` (the script owns `groups/` and overwrites both). Edit entry files in `entries/`, then run from the repository root:

```sh
node <core>/skills/reg/generate-index.mjs <registry folder>
```

- **Atomic writes**: if any rule breaks, nothing is written; each error names the file and fix.
- **Exit codes**: `0` = up to date or written; `1` = rule broken or (with `--check`) files out of date; `2` = bad CLI args or broken `KIND.json`/`TAGS.json`.
- **What it rewrites**: entry front matter (canonical order/quoting), `README.md` between markers, and `groups/*` (also normalizes CRLF → LF and strips BOM). It never alters entry body text, `README.md` front matter, or text outside markers.
- **Flags**:
  - `--check`: check without writing (run before committing; wire into `make check-rules` / `make generate` if the host defines them).
  - `--base <branch>`: compare against `README.md` on `<branch>` (run before merging / in CI). Every ID indexed there must still have a file, and every retired ID must stay retired — except kinds with `"allowDeleteRetired": true` (such as `issues`), where `RETIRED` entries may be deleted with `--prune-retired` once `next-id: <N>` is recorded in `README.md` (`next-id` never decreases; deleted IDs below it can never be reused). Without `--base`, deleting an entry together with its index row goes unseen.
  - `--prune-retired`: (only when `KIND.json` sets `"allowDeleteRetired": true`) deletes `RETIRED` entry files, records/advances `next-id: <N>` in `README.md`, and regenerates indexes.
  - `--verify-commands`: verifies every live entry's command field (see below). **Security**: only this flag executes external commands; never run it on an unreviewed branch.

### Check by hand (what the script cannot see)

`generate-index.mjs` enforces all structural, front-matter, ID-gap, quote, condition, term-uniqueness, group-anchor, and Markdown-hygiene rules automatically. Check these **by hand**:

- No two registry folders of the same kind share a prefix; only the global registry of a kind uses `""`.
- An entry merged into another registry points to an existing live entry.
- Every group name is in sentence case.
- Any check-by-hand items listed in `reg-<kind>/SKILL.md`, and the `--<noun>-id` script contract below.

## Prove that a check exists (`"command": true` fields, e.g. `checked-by`)

A command field is a reference proving a check exists and owns the entry (not usage docs):

- **Form**: plain words only (no quotes or shell characters ``; | $ # & < > ` \``). Start with a repo-relative file path containing `/` (no spaces, exact case; symlinks must stay inside the repo), optionally preceded by `node`, `sh`, `bash`, or `python3` (never `echo` or another program), e.g. `node scripts/rule-checks.mjs check my-check` or `./scripts/rule-checks.mjs`. Front-matter quoting added by the script is YAML quoting, not part of the command.
- **Verification (`--verify-commands`)**: runs `<value> --<noun>-id <ID>` (e.g. `--rule-id`) without a shell from the repo root in its own process group (30 s / 1 MB limit, then kills the group):
  - exits `0` for the entry's own ID;
  - exits non-`0` for random nonexistent IDs (free number above last entry, free letter suffix on a taken number such as `XR-07q`, number above every entry);
  - exits non-`0` for at least one of up to 10 random IDs enforced by other checks;
  - exits non-`0` for every retired ID of the folder (retired entries keep no command field);
  - prints nothing to stdout/stderr on any answer.
- **Check-script contract (review by hand)**: answer solely from its own enforced-ID list (no check execution, file reads, or network); still fail on unknown options or extra args (excusing only missing required args/options); answer yes for option-gated rules (e.g. `--base`) only when that option is present in `<value>`; exit non-`0` for unknown check names.

## PROSE discipline (rules, definitions, and entries)

Follow these standards across all registry entries to avoid past audit defects:

- **Exact, falsifiable predicates**: state the exact obligation, scope (`Scope:` / `Terms:`), and narrow justified exceptions — never vague intuition, tautologies, or self-canceling exceptions.
- **One atomic invariant per sub-rule**: split compound obligations into `.1`, `.2`, …; never hide a second obligation in a parenthetical.
- **Cite defined terms by ID**: never redefine a term inline or reuse one English word for two meanings (`check-terms.mjs` enforces unique live term names/aliases).
- **Repo-agnostic core prose**: in `<core>/rules/`, cite manifest sections (`npm-manifest.json#<section>`) and defined kinds (`TOPOD-*`), never host-repo package names or paths.
- **No reserved tool folder names**: avoid naming a book folder after a gitignored/tool-reserved directory (e.g. `deps/`, not `dependencies/`).
- **Keep rule IDs out of public text**: never cite rule IDs in user-facing `README.md`, `docs/`, or published `pkg/` files.
- **Standalone `short`**: one sentence ending with a period that never misleads an agent reading only `short`.

## Entry front matter and Markdown rules

```markdown
---
id: AD-02
tag: EVOLVING
group: Releases
name: Widget batch
aliases:
  - batch
  - release batch
short: The widgets that one release ships.
---

# Widget batch

<Body text.>
```

- **Order & values**: `id`, `tag`, optional `group`, then `KIND.json` fields in order. Values must be non-empty with no leading or trailing spaces. The script normalizes order and Prettier-compatible `singleQuote` quoting (single quotes with `''` escaping; double quotes only for backslashes or more `'` than `"`; auto-quotes YAML non-strings like `true`, `1.0`, dates, colons, ` #`, or leading non-alphanumeric/`(`).
- **Tags**: exact spelling from `TAGS.json`, no brackets (`[TAG]` is a YAML list). Never repeat the tag in body text outside code.
- **Lists**: block form (`  - <item>` per line), `[]` when empty (script omits empty optional lists). Avoid inline `[a, b]` (triggers Markdown link-reference warnings; script rewrites it).
- **Markdown hygiene** (required because text is copied into `groups/`): use `#` headings (never `===`/`---` underlines), Markdown links/images (never HTML), closed code fences, no heading whose anchor matches an ID, and unique link-reference labels across the entire registry folder.

## `README.md` and `groups/`

```markdown
---
kind: definitions
prefix: A
groups:
  Releases: How a widget reaches users.
---

# Definitions

One sentence saying who uses these entries.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->
<!-- END GENERATED INDEX -->
```

- Front matter starts on line 1 with `kind` (matches `<core>/skills/reg-<kind>/`), `prefix` (capital letters, or `""` for global), optional `next-id` (only when `allowDeleteRetired: true`), and optional `groups`.
- Between the two markers (each once, alone on its line, outside code), the script generates the prefix line, tag table, optional kind note, link to `groups/all.md`, and index tables (`## Groups` + `## No group` + one `## <Group>` table per declared group in front-matter order, or one unheaded table if ungrouped).
- `groups/<anchor>.md` and `groups/all.md` contain every **live** entry (retired entries stay in the index only) with adjusted headings and relative links. Link to `groups/all.md#<id>` (stable across renames and group moves), not `groups/<group>.md#<id>`. Always edit `entries/<ID>.md`, never `groups/`.

## IDs, prefixes, terms, groups, and tags

- **IDs (`<P><L>-<NN>`)**: `<P>` = `README.md` prefix (`""` for global, else uppercase letters), `<L>` = `KIND.json` letter, `<NN>` = next number (two digits from `01`, three digits after `99`, no gaps; if `README.md` has `next-id: N`, assign `N` and raise `next-id` to `N+1`). Optional letter suffixes (`XR-07a`, `XR-07b`, contiguous from `a`) if `KIND.json` sets `"suffixes": true`. Never change or reuse an ID; file name is always `entries/<ID>.md`. Check existing prefixes with:
  ```sh
  grep -rn 'IDs in this file start with' --include=README.md .
  ```
- **Terms (`"term": true` fields)**: unique case-insensitively across all live entries and within an entry; retired entries empty their term lists so replacements can claim them.
- **Groups**: optional `  <Group>: <one-sentence description.>` in `README.md` (quote if YAML-special like `:` or `#`). Sentence case, starts with letter/digit, no YAML-special chars, cannot be `Groups`, `No group`, `All`, or collide with another `README.md` heading anchor. Entries use 0 or 1 declared group (exact spelling; declared groups may be empty; retired entries keep theirs). Renaming/removing a group deletes its old `groups/` page and `README.md` heading — search the repo for broken links.
- **Tags**: defined in `TAGS.json` (must keep `RETIRED`). Changing `TAGS.json` requires re-running `generate-index.mjs` on every registry of that kind.

## Common workflows

- **Start a registry**: pick an unused prefix → create `README.md` + `entries/<P><L>-01.md` (same commit; git ignores empty dirs) → run `generate-index.mjs`.
- **Add an entry**: check existing entries in this folder and the global registry of the kind (e.g. `./fhevm-npm-cli reg --list`; follow `reg-<kind>` if covered) → take next ID (if `README.md` has `next-id: N`, assign `N` and raise `next-id` to `N+1`) → create `entries/<ID>.md` (setting `group` if a declared group fits) → run `generate-index.mjs`.
- **Change an entry**: edit `entries/<ID>.md` → run `generate-index.mjs` → search repo for ID & term values and mark broken rules `STALE` (with an evidence line per `reg-rules` for legacy books). If the meaning changes enough to invalidate existing citations, retire and add a new entry instead.
- **Retire an entry** (never delete directly; retired entries stay retired — for `allowDeleteRetired: true` kinds, retire first, then optionally `--prune-retired`):
  1. Note term values to search in step 6.
  2. Set `tag: RETIRED`; move replaced term values to the replacement entry if applicable, and empty every term list (`[]`); keep title and other fields (no `requiredWhen` fields needed; remove command fields).
  3. Set the `"summary": true` field to `Merged into <ID>.`, `Replaced by <ID>.`, or `No longer used.` (an ID in the same book must be live; cross-book IDs are checked by hand).
  4. Replace body text with the exact same sentence as a quote (`> Merged into AD-01.`); a title may remain, nothing else.
  5. Run `generate-index.mjs`.
  6. Search the repo for the retired ID and old terms; mark affected rules `STALE`.
- **Convert an existing file**: create `README.md` + `entries/` → split into `entries/<ID>.md` (add `<P>` if old IDs lack a prefix and the target is not the global registry — the only time an ID may change — and update all citations) → fix relative links → move old headings/fields/tags into front matter → resolve duplicate terms with owner → run `generate-index.mjs`.

## Add a kind

1. Create `<core>/skills/reg-<kind>/` (and `.claude/skills/reg-<kind>` symlink if used) with `SKILL.md` (`name: reg-<kind>`), `TAGS.json` (uppercase tags → one-line meanings; must include `RETIRED`), and `KIND.json`:
   ```json
   {
     "letter": "D",
     "noun": "definition",
     "plural": "definitions",
     "suffixes": false,
     "allowDeleteRetired": false,
     "excludeFromAreaList": false,
     "tagLabel": "Definition tag",
     "fields": [
       { "key": "name", "label": "Name", "type": "text", "title": true, "term": true },
       { "key": "aliases", "label": "Aliases", "type": "list", "term": true },
       { "key": "short", "label": "Short definition", "type": "sentence", "summary": true }
     ],
     "note": { "tag": "EVOLVING", "text": "Shown in the index while that tag exists." }
   }
   ```
2. **Kind & field spec**: `letter` must be a single uppercase letter unique across all kinds. Each field has `key`, `label`, and `type` (`text`: single line, any sentences | `sentence`: one sentence ending with a period | `list`: block `  - item` lines | `choice` with `values` — choices cannot be terms | `date`: valid `YYYY-MM-DD`). Exactly one `text` field has `"title": true` (required, or optional with `"requiredWithout"`), and exactly one required `sentence` field has `"summary": true`. Optional flags: `"term": true`, `"optional": true`, `"command": true` (`text` fields only), `"index": false` (omit from index table, keep on group pages; title/summary always stay), `"lines": true` (one bullet per list item on group pages), `"maxWords": <N>` (max words on a string field), `"requiredWithout": ["<field>"]` (makes an optional field required when all named fields are absent), and conditions `"allowedWhen"` / `"requiredWhen"` (optional fields only; map `tag` or a `choice` field to allowed values or `{ "not": [...] }`; multiple keys are ANDed; no invalid/duplicate values and no tautological, impossible, or retired-only conditions). Optional top-level flags: `"maxLines": <N>` (max body lines on live entries), `"allowDeleteRetired": true`, `"excludeFromAreaList": true` (omit from bare `reg --list <AREA>`), and `"note"` (`tag` must exist in `TAGS.json`).
3. New kinds are discovered dynamically by `generate-index.mjs` and `./fhevm-npm-cli reg --kinds` — never hardcode kind lists in code or skills.
