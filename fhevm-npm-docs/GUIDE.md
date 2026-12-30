# Everyday dev loop

Run every command of this guide from the workspace root, the folder that holds the `Makefile`, unless the text
says otherwise. `<vN>` is the current generation and `<vN-1>` the previous one (`generations` in
`npm-manifest.json`); replace them in a command with the folder name. `<N>` is the version of `<vN>`, as `major.minor`.

Make owns the cross-package dependency graph and speaks to each package through its verbs (`fmt`, `lint`,
`compile`, `check`, `test`, `generate`, `clean`).

```sh
make install-ci             # install exactly what the lockfiles record; run it after a pull or a branch change
make build                  # THE everyday command: fmt-check, forge compile, lint, then compile
make compile                # artifacts only, in dependency order: no formatting, lint or generation, but it runs
                            # the pre-build fhevm-npm checks first, and forge for forge-fhevm-std
make test-cleartext-v-cur   # pre-build checks + compile + one package's tests (same shape: test-cleartext-v-prev,
                            # test-forge-std, test-hh-v3-plugin, test-hh-v3-template, test-hh-v3-e2e,
                            # and test-hh-v2-plugin, test-hh-v2-template, test-hh-v2-e2e)
make test-cleartext-v-cur-fast # the same for <vN>, without the slow create2 suites
make lint                   # every package's lint except <vN-1>, which is frozen; compiles what each lint needs first
make fmt                    # rewrite formatting everywhere (fmt-check verifies without writing)
make check-pre              # the offline checks that need no build output, except check-vendored-origin
make check-post             # after `make build`: the deliverable gates (publint/attw, contract sizes, configs, vendored)
make clean                  # remove build outputs, ./tarballs, ./test-logs and the temp folders of the consumer tests and
                            # of the npm cache; never touches tracked files
make rebuild                # clean, then compile from scratch (no formatting or lint)
make ci-fast                # before a commit: works on a dirty tree, skips the create2 suites, the consumer tests and
                            # the <vN-1> tests; runs `generate` and fails if that changes a file
make ci-test-engine         # before a push: the gates of `ci`, with the tests run in parallel (see TESTS.md)
make ci                     # every gate, from a clean tree; refuses to start if `git status` is not empty
make distclean              # undo install+build: build outputs, node_modules, forge deps
                            # (shows every deletion list, then asks once; without a terminal it stops unless you pass
                            # FORCE=1, as do the two targets below that call it; explicit paths, never git clean;
                            # fhevm-npm/node_modules is kept so the CLI stays runnable)
make regenerate-package-lock # distclean PLUS the install lockfiles (workspace root + each hardhat cluster) —
                            # the next install re-resolves every range; review and commit the lock diffs
                            # (spotless worktree only)
make ci-from-scratch        # the strongest proof: distclean everything, install, then every ci gate
make graph TARGET=<t>       # show what <t> would run, without running anything
make help                   # list every documented target
```

Generation is separate from the build, on purpose — generated files are committed build sources.
Regenerate ONLY after changing a generator input (for example a contract in pkg/src, pkg/forge/src, an
export.manifest.json, `cleartext-config.json`, `fhevm-chains.config.json`, `fhetest-deployments.json`,
common-vendored/ or a vendored pin), then inspect the diff and commit it.

```sh
# ALL packages — the complete, always-correct form. In order:
#   1. renders fhevm-chains.config.json into common-vendored/src/fhevm-chains.ts, and cleartext-config.json into its
#      faces: common-vendored/src/cleartext-config-<vN>.ts, and in each generation
#      pkg/src/cleartext/shared/LibFhevmCleartextConfig.sol and scripts/cleartext-config.sh, plus the
#      docs/reference/cleartext-constants.md page of forge-fhevm-std and of the Hardhat v3 plugin;
#   2. syncs vendored content;
#   3. runs the `generate` of <vN-1>, <vN> (pre-phase -> forge compile -> post-phase) and forge-fhevm-std
#      (pre-phase -> forge compile);
#   4. rewrites the version blocks and the error pages of the docs.
# Step 2 compares the pinned copies with upstream. It downloads each pinned commit that is not in its cache, and the
# private zama-ai/fhevm needs an authenticated `gh`. With CI=true, it does not read zama-ai/fhevm:
# it checks the digests, and compares the deployed contracts with the public zama-ai/zama-protocol.
make generate

# ONE package — from the workspace root, or `npm run generate` from inside the package directory:
npm run generate -w @fhevm/host-contracts-cleartext-<vN>-dev
npm run generate -w @fhevm/forge-std-dev            # reads the forge payload of <vN>: generate <vN> first

# A single package's `generate` assumes vendored content is already in sync (it is committed, so
# this holds unless you changed common-vendored/, a vendored pin, cleartext-config.json or
# fhevm-chains.config.json — in that case regenerate the vendored sources and sync first):
npm run generate -w @fhevm/sdk-vendored-dev
./fhevm-npm-cli sync vendored

# To AUDIT vendored content without writing anything (fails on any difference): the copies of common-vendored/
# equal their source, and each pinned copy matches the digest recorded in npm-manifest.json. It is offline: it
# never reads the upstream commit. `./fhevm-npm-cli sync vendored` does, and rewrites a copy that differs.
make check-vendored
make check-vendored FHEVM_NPM_ARGS=-vv

# To AUDIT the generated cleartext-config faces without writing anything: re-renders every face of
# cleartext-config.json in memory and fails if a committed one differs.
make check-cleartext-config

# Deployed chain addresses (fhevm-chains.config.json): every fhevm host-contract and gateway
# address on mainnet, testnet and devnet, rendered from the private protocol registry (source.commit records
# the revision of the last sync). Both need the network and an authenticated `gh`.
make sync-fhevm-chains                              # catch up with the registry's main head, then `make generate`
make check-fhevm-chains                             # read-only: is the file current with that head?
                                                    # (registry commits that touch no fhevm address stay green)

# Finer-grained still, inside a package: one generator at a time, e.g.
# `npm run generate:exports` after editing export.manifest.json — no forge compile needed for
# pre-phase generators.

make check-generated        # the regeneration gate: deletes every generated file, regenerates,
                            # requires the tree to come back spotless (clean worktree only)
```

Never run `clean-generated` on its own in a dev loop: it deletes committed files and exists for the
gate above.

The fhevm-npm CLI has two short invocation forms from the workspace root — `./fhevm-npm-cli <command>`
(the launcher the Makefile itself uses), and the executable entry file `./fhevm-npm/fhevm-npm.ts <command>`.
The two are equivalent; this guide uses the first. Add `--help` to a command to list its options.

Inside one package (from its directory), the same verbs work without orchestration — `npm run build`
(the sweep: fmt:check, lint, compile), `npm run fmt`, `npm run lint`, `npm run compile`, `npm run test`,
`npm run check` — plus its own finer-grained leaves (`test:forge`, `lint:internal`, ...). Not every package has every
verb: `npm run` lists what a package has.

# Installation roots (clusters)

`make install` covers four npm INSTALLATION ROOTS, one per hardhat major plus the workspace root and
fhevm-npm: `hardhat/v2` and `hardhat/v3` are each their own npm workspace (own package.json
`workspaces`, own lockfile, own node_modules). One root per hardhat major is what guarantees every
member of a cluster resolves the SAME hardhat instance — natively, with no symlinks: hardhat's
environment is a per-module singleton, and a plugin and its consumer must share one copy. Cross-root
dependencies are explicit `file:` links (plugin -> `host-contracts-cleartext/<vN>/pkg`, v2 plugin owner -> `common`). Cluster members are reached with
`npm --prefix hardhat/v2 run -w <name> <script>` — the Makefile's run-hh-v2/run-hh-v3 macros.

# Reinstalling after `make distclean` or `make regenerate-package-lock`

After `make distclean`, one command restores the dependencies — the lockfiles were kept, and `npm ci` installs exactly
the versions they record. Then `make build` restores the build outputs:

```sh
make install-ci   # one `npm ci` per installation root (workspace root, fhevm-npm, hardhat/v2, hardhat/v3) + forge deps
```

After `make regenerate-package-lock`, use `make install`: `npm ci` refuses to run without a lockfile. The install
lockfiles are gone (the workspace root's and each hardhat cluster's), so `npm install` RE-RESOLVES every dependency range to the newest
in-range versions and writes new lockfiles. That is the point of regenerate-package-lock — a deliberate dependency
upgrade — and the lock diffs are the deliverable:

```sh
make install                              # re-resolves and rewrites every install lockfile
git diff -- '*package-lock.json'          # review what actually moved
make build && make test                   # prove the new resolution before committing
git add -A && git commit
```

`make regenerate-package-lock` does not touch fhevm-npm's lockfile (the autonomous orchestrator manages its own — delete
`fhevm-npm/package-lock.json` and run `npm --prefix fhevm-npm install` to upgrade it deliberately)
nor the consumer-fixture lockfiles (`./fhevm-npm-cli test-consumer-regenerate-package-lock`).

Two targets move dependencies without deleting a lockfile: `make update-dependencies` raises the `^`/`~` floors to the
newest in-range version older than 72 hours (never peers or pins, and only `devDependencies` in published packages), and `make sync-pinned` applies the pins of `npm-manifest.json`. Before you push a
lockfile change, run `make check-safechain`: it says whether CI can install every locked version now.

# Bumping a published version

`versions.json` is the ONE authority for every published payload's version (NR-36); package.json
versions, lockfile lines and generated version text are derived from it. Never edit a payload's version by hand or with
`npm version` — edit the central file, preview, apply:

```sh
make version-list                 # central vs package.json for every payload, and channels
$EDITOR versions.json             # e.g. "./hardhat/v3/plugin/pkg": "<N>.2" -> "<N>.3"; alphas go here too: "<N>.3-alpha.0"
make version-plan                 # "central edit" + "would reconcile": the exact files and lines, nothing written
make version-apply                # writes them, refreshes the affected lockfiles, checks the result, updates the doc pages
                                  # then finish by hand: see "does not update everything" below
git add -A && git commit -m "chore: bump @fhevm/hardhat-plugin-v3 to <N>.3"
```

Because member edges are `file:` links, a bump changes NO dependency spec anywhere. `version apply` changes only version text:

- the `package.json` of the payload;
- its line in the lockfile of each installation root that records it: one for a plugin or for forge-fhevm-std, three
  for the host-contracts of `<vN>`, none for those of `<vN-1>`;
- its entry in the lockfile of each isolated consumer fixture that installs it;
- for forge-fhevm-std, `pkg/src/StdFhevmVersion.sol`;
- the version blocks of the doc pages, which `make version-plan` does not list.

`version apply` does not update everything. Finish the bump by hand, before you commit:

```sh
./fhevm-npm-cli sync hh-v2-constants    # after a bump of the host-contracts of <vN>, or `make check-pre` fails (NR-88)
git grep -nF '<old version>'            # what is left: the pkg/README.md of host-contracts and of forge-fhevm-std, and
                                        # foundry/forge-fhevm-std/test/spec/ApiContractBasics.t.sol
make check-pre
```

`version apply` refuses unless the worktree is clean or holds only the central edit, not staged. A version only moves
forward; `./fhevm-npm-cli version apply --allow-downgrade` waives that when nothing was published under the old
version. On a failure it leaves the diff and refuses to run again until only `versions.json` is modified.
`make check-pre` runs `version check`, so a tree whose derived versions drifted from the central file fails ci.

# Publishing a payload (rendering the file: links)

A published payload links other payloads with `file:` (NR-15) — correct here, meaningless on npmjs.com.
`publish pack` renders each link to a tilde on the target's version (`~<N>.2`, NR-38; a prerelease
renders as the exact version) in a staged copy
and packs that; `publish check` proves the tarball; `publish order` says which payload goes first. Nothing
in fhevm-npm publishes — `npm publish <tarball>` is CI's, with its credentials and dist-tag. `publish pack` does not
build: run `make build` first, or the tarball lacks the compiled output.

```sh
make publish-order                                          # ./host-contracts-cleartext/<vN>/pkg before ./hardhat/v3/plugin/pkg
make publish-render PAYLOAD=./hardhat/v3/plugin/pkg         # the diff npmjs.com will see, plus the packed file list
make publish-pack   PAYLOAD=./hardhat/v3/plugin/pkg         # ./tarballs/fhevm-hardhat-plugin-v3-<version>.tgz
make publish-check  PAYLOAD=./hardhat/v3/plugin/pkg         # checks that tarball: no file: spec, central version,
                                                            # rendered ranges, every declared entry point inside
./fhevm-npm-cli publish check ./hardhat/v3/plugin/pkg --check-npmjs   # + the dependency IS on npmjs, this version is NOT
make publish-rehearse                                       # compile, then pack, check and audit every payload of a release
```

The dependency must be on npmjs.com before its dependents. The release workflow, `sdk-cleartext-publish-release.yml`,
runs `publish rehearse` on the whole set first, then publishes in a fixed order: the host-contracts of `<vN>`, the
Hardhat v3 plugin, then forge-fhevm-std, on npm and then on Soldeer. Each payload is checked again just before it is
published. With `--check-npmjs`, `--retries`/`--retry-delay` absorb registry propagation. The `hardhat/v2`
plugin is no longer released. The dev owners' `npm run pack:tarball` is the same `publish pack`.

# Changing a vendored origin (pin bump)

This section is about the pinned copies of upstream content; `npm-manifest.json` declares each one's origin in `source`
(`repository`, `tag`, `commit`, `digest`). `bump vendored` is the only writer of `source` (NR-42a): never edit
the tag, the commit or the digest by hand.

## 1. Move the pin

```sh
make bump-vendored PKG=./host-contracts-cleartext/<vN> TAG=<tag> CHECK=1   # report what would move, write nothing; fails if a pin would move
make bump-vendored PKG=./host-contracts-cleartext/<vN> TAG=<tag>
```

It resolves the tag to its commit with `git ls-remote`, downloads the upstream trees, rewrites the copies,
writes the tag, commit and digest into `npm-manifest.json`, and regenerates `fhevm.vendoredFrom`. It needs
`forge`, the network, and credentials that can read the private `zama-ai/fhevm`, for `git` and for `gh`. Every `source`
pin under `PKG` moves to the same commit (NR-42c).

It does not move the `deployed` pin that the host contracts of `<vN>` also have (NR-42d): the code deployed on Ethereum
mainnet, which decides what the copies hold. When a deployed file differs from the new tag, the command fails and
writes nothing. Edit `deployed` (`commit`, `folders`) and `deployedFromOlder` by hand first, then run it again.

## 2. Regenerate everything

Everything derived from the vendored sources regenerates behind them:

```sh
make generate
```

## 3. Audit

The copies match their sources and the new digest:

```sh
make check-vendored
```

## 4. Review and commit as ONE change

The manifest pin, the re-vendored sources and the regeneration ripple belong in a single commit;
splitting them leaves the regeneration gate red in between.

```sh
git diff          # review: the upstream contract diff plus the regenerated files
git add -A && git commit
```

## 5. Validate

New upstream contracts can shift ABIs, versions and test expectations — expect real follow-up work,
not just churn. For host-contracts-cleartext, follow the checklist in
[host-contracts-cleartext/<vN>/README.md](../host-contracts-cleartext/v14/README.md), then:

```sh
make build
make test-cleartext-v-cur
make ci           # the full gate, now that the tree is committed
```

# Developing and running ESM/CJS consumer tests

## 1. To rebuild the tested package (not the test itself)

```sh
# Make owns the package dependency graph:
make compile-package PACKAGE=./host-contracts-cleartext/<vN>
```

or

```sh
./fhevm-npm-cli test-consumer ./host-contracts-cleartext/<vN> --build-linked-dependencies
```

or, for one consumer, `<type>` being `esm` or `cjs`

```sh
./fhevm-npm-cli test-consumer ./host-contracts-cleartext/<vN>/test-consumer/<type> --build-linked-dependencies
```

The two `test-consumer` forms also install the consumer in a temporary folder and keep it, because they have no `--run`.
`./fhevm-npm-cli test-consumer --list` shows every registered consumer, and `make test-consumer-ci` runs them all.

## 2. To run the 'esm' tests (without building the tested package)

```sh
./fhevm-npm-cli test-consumer ./host-contracts-cleartext/<vN>/test-consumer/esm --run --ci
```

## 3. To run the 'cjs' tests (without building the tested package)

```sh
./fhevm-npm-cli test-consumer ./host-contracts-cleartext/<vN>/test-consumer/cjs --run --ci
```

## 4. To run a single consumer test file

`--test-file` selects one file of the consumer, which must have a `test:file` script; `--run` executes it.

```sh
./fhevm-npm-cli test-consumer \
  ./host-contracts-cleartext/<vN>/test-consumer/esm \
  --test-file ./src/index.ts \
  --run \
  --ci
```

## 5. To rebuild the tested package and run the tests (keep the lock file)

```sh
# esm + cjs
./fhevm-npm-cli test-consumer ./host-contracts-cleartext/<vN> --build-linked-dependencies --run --ci
```

```sh
# esm only
./fhevm-npm-cli test-consumer ./host-contracts-cleartext/<vN>/test-consumer/esm --build-linked-dependencies --run --ci
```

## 6. To regenerate the lock files, rebuild the tested package and run the tests

The command keeps each locked version that still satisfies its range. Add `--fresh` to resolve every dependency again.

```sh
# esm + cjs
./fhevm-npm-cli test-consumer-regenerate-package-lock ./host-contracts-cleartext/<vN>
./fhevm-npm-cli test-consumer ./host-contracts-cleartext/<vN> --build-linked-dependencies --run --ci
```

```sh
# esm only
./fhevm-npm-cli test-consumer-regenerate-package-lock ./host-contracts-cleartext/<vN>/test-consumer/esm
./fhevm-npm-cli test-consumer ./host-contracts-cleartext/<vN>/test-consumer/esm --build-linked-dependencies --run --ci
```

## 7. To run any registered consumer project

The selected project must be registered in the `consumerTests` of a published package in `npm-manifest.json`, and have a
`package.json`, a `test` script and at least one manifest-listed `file:` dependency. An isolated consumer replays its
committed `package-lock.json`; without one it is resolved fresh with a warning, and `--ci` turns that warning into an
error. A workspace member, such as a Hardhat template, has no lockfile of its own (NR-64) and is always resolved fresh.

`--build-linked-dependencies` asks the Makefile to compile the dev owners of the linked published packages before the
consumer is copied, installed and tested. Make remains responsible for the order of the prerequisites, and it compiles
them on every run: there are no build stamps. Published runtime dependencies are followed recursively, through a `file:`
link or when their exact package name and version identify another manifest candidate; they do not need artificial
direct `file:` declarations in the consumer's `package.json`.

```sh
./fhevm-npm-cli test-consumer \
  ./hardhat/v3/fhevm-hardhat-template/pkg \
  --build-linked-dependencies \
  --run \
  --ci
```
