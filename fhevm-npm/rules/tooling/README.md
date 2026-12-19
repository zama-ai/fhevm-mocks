# Tooling

Tooling rules govern TypeScript configs, Foundry versions and formatting, package lifecycle scripts, Prettier and
ESLint layouts, Solidity linter bans, and the test node port registry.

## The model

- **TypeScript** (TOOLD-01): every literal local path in an owned `tsconfig*.json` exists, and solution-style
  tsconfigs run under `tsc -b` (TOOLR-01).
- **Foundry**: one version pin in `npm-manifest.json#foundry.version`, `forge:*` scripts on Solidity owners, and
  shared `[fmt]` policy from `foundry.base.toml` (TOOLR-02).
- **Package scripts**: common hygiene verbs, `compile`/`build`, `generate`/`clean:generated` round trip, and derived
  `clean` targets (TOOLR-03).
- **Prettier and ESLint** (TOOLD-02, TOOLD-03): Prettier excludes `.sol`, packages re-export `prettier.base.mjs`,
  portable configs stay self-contained, and ESLint uses policy, shared layout, and local entry layers (TOOLR-04).
- **No Solhint**: no Solhint configs, declarations, binaries, or directives in owned Solidity (TOOLR-05).
- **Test ports** (TOOLD-04): every local test node port is allocated in `test-ports.config.json` (TOOLR-06).

## How-tos

- **Install the pinned Foundry version** (TOOLH-01).

## Verify

- `TOOLR-01`–`TOOLR-03` and `TOOLR-06` carry open check gaps (`TOOLI-02`, `TOOLI-04`, `TOOLI-06`–`TOOLI-07`, `TOOLI-10`).
- `TOOLR-03.2`'s untracked-output invariant is not script-checked (`TOOLI-06`); `TOOLR-03` returns a task-scoped
  prompt for it.
