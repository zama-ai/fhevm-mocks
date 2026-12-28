---
name: cli-commands
description: How to discover, filter, and inspect CLI commands of the repo-rules engine (<core>) without reading source files. Covers Tier 1 catalog browsing (`commands`), Tier 2 full contract lookup (`commands <path>` / `<cmd> --help` / `--json`), rule-to-command lookup (`--rule-check`), and the catalog bracket legend (`[owner | writes:... | net:... | rules]`).
disable-model-invocation: true
---

# Discover CLI Commands

Never read `<core>/engine/cli-options.ts` or command source files to learn how to invoke a CLI command. The live Commander tree is the single source of truth, queried through the `commands` subcommand.

Let `<cli>` be the repository's launcher (for example `./fhevm-npm-cli`, or `node <core>/fhevm-npm.ts` when running `<core>` directly).

## Two-tier discovery workflow

### Tier 1 — Browse or filter the catalog (1 line per command)

```sh
<cli> commands                          # every documented command (core, repo-plugin, test-engine)
<cli> commands --group <prefix>         # commands under a path prefix (e.g. "check distribution")
<cli> commands --owner <core|repo-plugin>
<cli> commands --search <term>          # case-insensitive match across path, summary, description, args, options
<cli> commands --rule-check <RULE-ID>   # commands that check <RULE-ID> (always includes `check --rule <RULE-ID>`)
```

### Tier 2 — Inspect one command's full contract before running it

```sh
<cli> commands <path...>                # owner, effects, flag overrides, enforced rules, args, options, exit codes
<cli> commands check --rule             # inspect the runnable `check --rule` group command itself
<cli> <command> --help                  # Commander help + Exit codes block
<cli> commands [filters|path] --json    # deterministic machine-readable JSON descriptors
```

If a positional argument expects a manifest package key (`[key]` / `<key>`), run `<cli> list-packages` or `<cli> version list` to see the valid keys for the current repository.

## Reading the catalog format

Each Tier 1 line has the form:

```text
<usage>  [<owner> | writes:<scope> | net:<yes|no> | <rules>]  <summary>
```

| Field    | Values                         | Meaning                                                                                                                                                      |
| -------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `owner`  | `core` \| `repo-plugin`        | `core` ships with `<core>`; `repo-plugin` is registered by the consuming repository's config file.                                                           |
| `writes` | `none` \| `local` \| `remote`  | Default workspace-root write scope (temp-dir scratch excluded): `none` (read-only), `local` (edits local files/git), `remote` (pushes/publishes externally). |
| `net`    | `yes` \| `no`                  | Whether the command performs network I/O by default.                                                                                                         |
| `rules`  | comma-separated IDs (optional) | Rule IDs enforced by this command; omitted when the command enforces no rules.                                                                               |

### Flag overrides, `effects.max`, and interactivity (Tier 2 & `--help`)

Both `<cli> commands <path...>` and `<cli> <command> --help` render a multi-line `Effects:` block when optional flags change default side effects (overrides compose per field):

```text
Effects: writes:local | network:yes
  with --check: writes:none
  with --local: network:no
```

- `effects.max` (in `commands --json`) — derived worst-case `{ writes, network }` across base effects and all `flagOverrides`. An agent gating without matching invocation flags against `flagOverrides` should gate on `effects.max`.
- `interactive:yes` — command prompts on stdin unless a non-interactive flag (such as `--force`) is passed;
- `Terms:` — `reg` definition IDs for domain terms used in `--help` (look up with `<cli> reg <ID>`);
- `Enforces:` — rule IDs plus any required/absent flag conditions (e.g. `NR-42a (--check, no --digest)`);
- `Exit codes:` — exact exit status contract (including usage errors).
