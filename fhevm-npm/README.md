# `@zama-ai/fhevm-repo-rules-core` (`fhevm-npm`)

Standalone, Node-native TypeScript rule engine and CLI (`zama-ai/fhevm-repo-rules-core`, mounted here at `fhevm-npm/`).
It owns its own dependencies, TypeScript configuration, JSON Schemas, generic rule books, registry skills, and tests,
and statically imports no code from the host repository.

## Standalone Submodule Layout

```text
fhevm-npm/                              # @zama-ai/fhevm-repo-rules-core
├── engine/                             # TypeScript engine, CLI, built-in plugins, CEL index, tests
│   ├── base/                           # Core engine, checks, CEL runtime
│   ├── cel/                            # CEL rule index (npm-manifest.rules.json)
│   ├── commands/                       # CLI commands & unified `check --rule <ID> --json`
│   ├── plugins/                        # Built-in sibling plugins (foundry, generations, vendoring, documentation, live-chains, fhetest)
│   └── test/                           # Engine, boundary, and standalone smoke tests
├── rules/                              # 14 generic + built-in plugin rule books + RULE-BOOKS-PREAMBLE.md
├── schemas/                            # Shared JSON Schemas (contract between engine, rules, and host repo)
├── skills/                             # Canonical `reg*` registry authoring skills & validator scripts
├── fhevm-npm.ts                        # 1-line executable entrypoint shim -> ./engine/fhevm-npm.ts
└── package.json                        # Standalone root package (check, typecheck, test, prettier)
```

## Extending from a Host Repository

A consuming repository wires repo-local plugins (rule books, deciders, CEL facts, CLI commands, and JSON Schemas) via
`<repo-root>/repo-rules.config.ts` (or `<repo-root>/fhevm-npm.config.ts`) using Hardhat v3-style `defineConfig`:

```ts
import { defineConfig } from './fhevm-npm/engine/plugins/contract.ts';
import { myRepoPlugin } from './repo-plugins/my-repo/index.ts';

export default defineConfig({
  plugins: [myRepoPlugin],
});
```

Repos that only need the built-in plugins omit the config file entirely. Declarative policy data and machine-verifiable
invariants always stay in `npm-manifest.json`, JSON Schemas, and `.cel` rules.

## Common Commands

```sh
npm install
npm run check                           # typecheck + unit tests
node ./fhevm-npm.ts check --rule TOPOR-01 --json
node ./fhevm-npm.ts check cel
node ./fhevm-npm.ts check json-schemas
node ./fhevm-npm.ts reg TOPOR-01
node ./fhevm-npm.ts check names
node ./fhevm-npm.ts check dependencies
node ./fhevm-npm.ts check pinned-dependencies
node ./fhevm-npm.ts check package-json
node ./fhevm-npm.ts check package-json-paths
node ./fhevm-npm.ts check workspaces
node ./fhevm-npm.ts check scripts
node ./fhevm-npm.ts check lockfiles
node ./fhevm-npm.ts check consumer-lockfiles
node ./fhevm-npm.ts check forge-std-chains
node ./fhevm-npm.ts check foundry
node ./fhevm-npm.ts check json-schemas
node ./fhevm-npm.ts check manifest-coverage
node ./fhevm-npm.ts check published-files
node ./fhevm-npm.ts check tsconfig-paths
node ./fhevm-npm.ts check tsc-mode
node ./fhevm-npm.ts check test-ports
node ./fhevm-npm.ts check env-vars
node ./fhevm-npm.ts check commit-scope
node ./fhevm-npm.ts check cleartext-config
node ./fhevm-npm.ts check generations
node ./fhevm-npm.ts check safechain
node ./fhevm-npm.ts check safechain --min-age-hours 72
node ./fhevm-npm.ts sync vendored
node ./fhevm-npm.ts sync vendored --check
node ./fhevm-npm.ts sync vendored --ci
node ./fhevm-npm.ts sync pinned
node ./fhevm-npm.ts sync pinned --check
node ./fhevm-npm.ts update dependencies --dry-run
node ./fhevm-npm.ts update dependencies
node ./fhevm-npm.ts update dependencies --min-age-hours 48
node ./fhevm-npm.ts bump vendored ./host-contracts-cleartext/v13 --tag v0.13.6
node ./fhevm-npm.ts bump vendored ./host-contracts-cleartext/v13 --tag v0.13.6 --check
node ./fhevm-npm.ts sync fhevm-chains --latest
node ./fhevm-npm.ts check fhevm-chains-origin
node ./fhevm-npm.ts check fhetest-consistency
node ./fhevm-npm.ts check fhetest-deployments --chain bsc_testnet
node ./fhevm-npm.ts check host-contract-versions
node ./fhevm-npm.ts check host-contract-versions --chain bsc_testnet
node ./fhevm-npm.ts check deployments
node ./fhevm-npm.ts check deployments --base origin/release/0.13.x
node ./fhevm-npm.ts check md-links
node ./fhevm-npm.ts check md-links --offline
node ./fhevm-npm.ts sync hh-v2-constants          # hh-v2-constants: Hardhat 2 only, delete with hardhat/v2
node ./fhevm-npm.ts sync hh-v2-constants --check  # hh-v2-constants
node ./fhevm-npm.ts generate chain-constants
node ./fhevm-npm.ts generate chain-constants --check
node ./fhevm-npm.ts version check
node ./fhevm-npm.ts version apply --dry-run
node ./fhevm-npm.ts version apply --check-npmjs
node ./fhevm-npm.ts version list
node ./fhevm-npm.ts version list --check-npmjs
node ./fhevm-npm.ts version list --check-npmjs --json
node ./fhevm-npm.ts publish order
node ./fhevm-npm.ts publish render ./hardhat/v3/plugin/pkg
node ./fhevm-npm.ts publish render ./hardhat/v3/plugin/pkg --json
node ./fhevm-npm.ts publish pack ./hardhat/v3/plugin/pkg
node ./fhevm-npm.ts publish check ./hardhat/v3/plugin/pkg
node ./fhevm-npm.ts publish check ./hardhat/v3/plugin/pkg --check-npmjs
node ./fhevm-npm.ts publish check ./hardhat/v3/plugin/pkg --check-npmjs --audit
node ./fhevm-npm.ts publish check ./hardhat/v3/plugin/pkg --audit --audit-level moderate
node ./fhevm-npm.ts publish rehearse
node ./fhevm-npm.ts scaffold ./hardhat/v3/fhevm-hardhat-template --out ~/try-template
node ./fhevm-npm.ts scaffold ./hardhat/v3/fhevm-hardhat-template --out ~/try-template --registry https://registry.npmjs.org
node ./fhevm-npm.ts test-consumer --list
node ./fhevm-npm.ts test-consumer ./host-contracts-cleartext/v12
node ./fhevm-npm.ts test-consumer ./host-contracts-cleartext/v12 --build-linked-dependencies --run
node ./fhevm-npm.ts test-consumer ./hardhat/v2/fhevm-hardhat-template/pkg --build-linked-dependencies --run --ci
node ./fhevm-npm.ts test-consumer --all --build-linked-dependencies --run --ci
```

The package exposes the same entry point as the `fhevm-npm` bin, so an installed or linked copy uses:

```sh
fhevm-npm [options] <command>
```

Verbosity is global and cumulative:

- no `-v`: print violations and command-specific result banners; successful npm subprocesses are silent;
- `-v`: add concise progress and success summaries while npm subprocess output remains silent;
- `-vv`: print detailed successes, timings, and normal npm subprocess output (the former `-v` behavior);
- `-vvv`: additionally run npm with `--loglevel verbose`;
- `-vvvv`: run npm with `--loglevel silly`.

Captured npm output is always printed when a silent subprocess fails.

Check commands have no command-specific options, except `check safechain --min-age-hours`. `test-consumer` accepts a package selector plus options for listing,
building linked dependencies, running and choosing or replacing its persistent output directory. Each consumer is
installed in isolation the way its own state dictates: `npm ci --install-links` when it carries a committed lockfile,
`npm install --install-links` when it is a workspace member (its installation root locks it, so it has none by policy)
or when an isolated consumer lacks one, which prints a warning. `--ci` turns that warning into an error and changes
nothing else. Without `--run`, it prints and preserves the
resulting directory for manual inspection. With
`--run`, it logs each directory below `${TMPDIR}/fhevm-npm-test-consumer/<consumer>/<format>`, executes `npm test` and
removes the marked format directory afterward; an explicit `--output` remains
available for inspection. The consumers are exactly those registered in `npm-manifest.json#consumerTests`: nothing is
discovered from directory names, scripts or dependencies. A selector names a consumer (key or package name), a published
payload, or that payload's dev owner; a payload or owner selector runs every suite it registers, and a consumer several
payloads register runs once; `--all` runs every registered consumer serially in source order. The CLI
recursively substitutes manifest-listed published runtime dependencies when their exact name and version match a local
candidate. The committed consumer manifest therefore only needs its genuine direct `file:` candidate. The CLI always
delegates linked package builds to the SDK Makefile, which owns prerequisite ordering and incremental build stamps. It
reads the manifest from `<root>/npm-manifest.json`; run
`fhevm-npm test-consumer --help` for details.

`update dependencies` raises every `^`/`~` floor to the newest in-range version published at least `--min-age-hours`
ago (default 72, a day beyond safe-chain's 48), then relocks each installation root with `npm install
--package-lock-only --before=<cutoff>` and regenerates each edited consumer fixture's lockfile with the same cutoff,
so a floor and its lock name the same version. Published packages move `devDependencies` only; `peerDependencies`, the
`npm-manifest.json` pins, exact versions and `file:`/`npm:` specs never move. It ends by comparing every floor it
covers with its lockfile, and fails on a lock still newer than its floor. `check safechain` asks registry.npmjs.org
when each version in every committed lockfile was published and fails on one younger than `--min-age-hours` (default
48, safe-chain's own) or listed in Aikido's malware feed. A package named in `SAFE_CHAIN_NPM_MINIMUM_PACKAGE_AGE_EXCLUSIONS`
(a comma-separated list, the one the workflows give safe-chain) skips the age test and keeps the malware test. Both
depend on the clock and the network, so neither is part of `make check`.

`publish check --audit` vouches for what a payload brings at the time it is published. Once `--check-npmjs` (which
`--audit` implies) has proven every dependency installable, the packed tarball is installed alone into a throwaway
project with `npm install --legacy-peer-deps --ignore-scripts`, and `npm audit` must report nothing at or above
`--audit-level` (default `high`). Peers are the user's to install, so they are excluded, and the probe's lockfile is
checked to prove it: a peer that reached it fails the check instead of being audited. The publish workflow runs it on
the exact tarball it uploads.

`publish rehearse` runs what a release runs for each payload it publishes — `publish pack`, then `publish check
--check-npmjs --audit` — before any of them is on npm, and prints one line per payload with the result of each step.
The set is every payload whose `distribution.npm.release` is `here`, in publish order; an npm package with `release:
none` is listed as not rehearsed. Since nothing is published yet, a dependency on another payload of the set is
satisfied by that payload's fresh tarball: the registry is not asked about it, and the audit installs it beside the
audited tarball. `make publish-rehearse` compiles first.

Exit code `0` means the check passed, `1` means policy violations were found, and `2` means the CLI, manifest or
workspace could not be loaded.
