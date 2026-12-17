---
name: check-before-publish
description: Run the network checks that `make ci` leaves out, before a publish or a release - chain addresses in sync with zama-ai/protocol-registry-internal, every live host contract at the version of its vendored source, the fhetest deployment blocks proven on chain, @fhevm/sdk, @fhevm/solidity (npmjs) and @fhevm-solidity (Soldeer) published at their minimum version, the READMEs and CHANGELOGs up to date, the address table of DebugZamaConfig.sol in sync with upstream ZamaConfig.sol and the registry, the live chain tests at the latest block (sdk-cleartext-tests-latest-nightly.yml) green on the commit, and every destination (npm, Soldeer, the Git mirror) holding every earlier release equal to its render. Reports, never fixes; starts the workflow only after asking. Use when the user is about to publish or release a package, or types /check-before-publish.
---

# Check before publish

Most of these checks need the network, an authenticated `gh`, live RPCs or the public registries, so they are not
in `check-pre` or `ci`. Run them all before every publish, from the repository root.

## Before you start

- `gh auth status` succeeds: `zama-ai/protocol-registry-internal` is private.
- The RPC variable of each live host is set, in the environment or in `.env` (`MAINNET_RPC_URL`,
  `SEPOLIA_RPC_URL`, `<ALIAS>_RPC_URL` for the BNB chains). `check fhetest-deployments` needs RPCs with archive
  state. A check that lacks one names the missing variable.

When something is missing, stop and tell the user what. Never print the value of an RPC variable.

## The checks

Run each one, even when an earlier one fails, and keep its full output:

1. `./fhevm-npm-cli check fhevm-chains-origin` (NR-95): the addresses of `fhevm-chains.config.json` match the
   latest commit of `zama-ai/protocol-registry-internal`.
2. `./fhevm-npm-cli check host-contract-versions` (NR-114): on mainnet, BNB mainnet, Sepolia and BNB testnet, every
   host contract answers `getVersion()` with the version its vendored source declares, in the current generation
   of `host-contracts-cleartext`.
3. `./fhevm-npm-cli check fhetest-deployments` (NR-111): `deployedAtBlock` and `seededAtBlock` of
   `fhetest-deployments.json` are exact on the live chains.

4. The protocol packages the published ones depend on exist at their minimum version. The minimum is the floor of
   the range that `dependencies.pinned` of `npm-manifest.json` gives the package, as `0.14.9` for `^0.14.9`:
   - `@fhevm/sdk` and `@fhevm/solidity` on npmjs. Ask the public registry, never the one of `~/.npmrc`:

     ```sh
     npm view @fhevm/sdk@<floor> version --registry https://registry.npmjs.org
     npm view @fhevm/solidity@<floor> version --registry https://registry.npmjs.org
     ```

     Each one passes when it prints the floor, and fails on `E404`.
   - `@fhevm-solidity` on Soldeer, at the floor of `@fhevm/solidity`: the docs of `@fhevm/forge` tell the user to run
     `forge soldeer install @fhevm-solidity~<floor>`.

     ```sh
     curl -sf "https://api.soldeer.xyz/api/v1/revision?project_name=@fhevm-solidity&limit=100" \
       | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const v=process.argv[1];const ok=JSON.parse(s).data.some(r=>r.version===v&&!r.deleted);console.log(ok?`@fhevm-solidity ${v} on Soldeer`:`@fhevm-solidity ${v} NOT on Soldeer`);process.exit(ok?0:1)})' <floor>
     ```

     It passes on exit 0. A `curl` failure means the registry did not answer: report it as not checked, not as a
     pass.
5. The READMEs and CHANGELOGs are up to date with what is about to be published. No command does this one: you
   read and compare. See [Check 5](#check-5-readme-and-changelog).
6. `node .claude/skills/check-before-publish/check-debug-zama-config.mjs`: the address table of
   `foundry/forge-fhevm-std/pkg/src/config/DebugZamaConfig.sol` follows upstream. It reads the installed
   `@fhevm/solidity` and fails unless that is the floor of the pin, and unless the file's `@notice` names the same
   version. Function by function, it compares the file with upstream `config/ZamaConfig.sol`: each address, each
   protocol id, and the config that each chain id is routed to. It then compares the address of each chain with
   the `mainnet` and `testnet` groups of `fhevm-chains.config.json`: the ACL, the executor and the KMS verifier.
   Check 1 proves that file current with the registry, so read check 6 together with check 1. A chain that the
   registry has and upstream does not is printed as `ℹ️`, not as a failure. Exit 1 prints each difference with
   both sides and their `file:line`.
7. The live chain tests at the latest block, on GitHub: `.github/workflows/sdk-cleartext-tests-latest-nightly.yml`.
   It runs every test of `ALL_TESTS.json` that reaches a live chain at its latest block
   (`test-engine run --latest --no-wallet --strict`), with the QuickNode RPCs of the repository secrets. See
   [Check 7](#check-7-the-live-chains-at-the-latest-block). It takes up to 90 minutes: start it first, run the other
   checks while it runs, and report it last.
8. The destinations hold every earlier release (DISTR-08 to DISTR-11), read-only and without credentials:

   ```sh
   ./fhevm-npm-cli check distribution exists -v
   ./fhevm-npm-cli check distribution npm --all -v
   ./fhevm-npm-cli check distribution soldeer --all -v
   ./fhevm-npm-cli check distribution git --all -v
   ```

   Each passes on exit 0 and fails on exit 1, with each finding under its sub-rule. Exit 2 is not checked, not a
   pass: name its `not decided` lines. An earlier release of a payload with a build is always exit 2 for
   `npm --all`: only its own release run decided it (DISTR-09.2).

`--chain <key>` narrows checks 2 and 3 to one host (`bsc_testnet`) or one `group.host` (`testnet.bsc_testnet`):
use it only to look again at a failure, never in place of the full run.

## Check 7: the live chains at the latest block

The workflow tests the commit at the head of the remote branch it is started on, never your working tree.

1. The commit to publish is pushed: `git fetch origin <branch>`, then `git rev-parse HEAD` equals
   `git rev-parse origin/<branch>`, and `git status --porcelain` lists no change to a tracked file. If not, stop and
   tell the user: the run would test other code. Never push for the user.
2. A run that already tested this commit counts, when it passed:

   ```sh
   gh run list -R zama-ai/fhevm-mocks --workflow sdk-cleartext-tests-latest-nightly.yml --branch <branch> \
     --limit 10 --json databaseId,headSha,status,conclusion,createdAt,url
   ```

   Take a run whose `headSha` is `HEAD` and whose `conclusion` is `success`. A chain moves on its own: name the date
   of that run in the report, and when it is older than a day, start a new one.
3. Otherwise start one, after asking the user: the run uses the shared runners and the QuickNode quota.

   ```sh
   gh workflow run sdk-cleartext-tests-latest-nightly.yml -R zama-ai/fhevm-mocks --ref <branch>
   ```

   Then find it with the `gh run list` above: the newest run whose `headSha` is `HEAD`. A night run on the same
   branch makes it wait (`concurrency`), so a queued run is not a failure.
4. Wait for it with `gh run watch <id> -R zama-ai/fhevm-mocks --exit-status`, in the background, and read its
   result: pass on `success` only. `cancelled`, `timed_out` or a run that never started is not checked, not a
   pass.
5. On a failure, give the proof: the failing tests from `gh run view <id> -R zama-ai/fhevm-mocks --log-failed`, and
   from the report, `gh run download <id> -R zama-ai/fhevm-mocks -n test-engine-latest-report -D <scratchpad>`, then
   `test-report.json`. A run that fails before any test with a missing RPC URL (`--strict`) means a secret is
   missing: say so, the chains were not tested.

## Check 5: README and CHANGELOG

Check only that they are up to date. Wording, style, typos and layout are out of scope: never report them.

### The files

- `CHANGELOG.md` at the root, and the changelog page of a product's doc, as
  `foundry/forge-fhevm-std/docs/changelog.md`.
- The `README.md` of each payload of `npm-manifest.json` (each `publishedRelPath`, as
  `hardhat/v3/plugin/pkg/README.md`), and the `README.md` beside that `pkg/`.

### What to compare them with

- The last release tag: `git describe --tags --abbrev=0 --match 'v[0-9]*.[0-9]*.[0-9]*' --exclude '*-*'`.
- What changed since it, per payload: `git log --oneline <tag>..HEAD -- <payload>` and
  `git diff <tag> HEAD -- <payload>/package.json`.
- `versions.json` (the versions about to be published), `dependencies.pinned` of `npm-manifest.json`, the
  `package.json` of each payload, and the remote branches (`git ls-remote --heads origin 'release/*'`).

### What is out of date

- A CHANGELOG has no entry for a version of `versions.json` that differs from the version at the last tag.
- An entry leaves out a change that a user of the package sees: a dependency or peer dependency range, an export
  added or removed, a behaviour change, a fix, anything breaking.
- A README names a version, a range, an install command or a generation that differs from the sources above.
- A README links to a branch, tag or path of an older generation, or to one that does not exist.

### Proof

Report a finding only with its proof, both sides quoted:

- the stale side: `file:line` and the line as it stands;
- the other side: `file:line` and the line, or the command and its output, that shows what it should say.

A suspicion without both sides is not a finding: look further or drop it. One proven finding is enough to fail
check 5.

## Report

Give a table: check, rule, pass or fail, and for each failure the lines of output that say what differs, or for
check 5 the proof of each finding. Then say plainly whether the publish can go ahead: only when all eight pass, check 8's exit 2 named.

## When a check fails

Change nothing. Report the failure and the command that would fix it, and ask the user before running it:

- `check fhevm-chains-origin`: `./fhevm-npm-cli sync fhevm-chains --latest` (`make sync-fhevm-chains`) rewrites
  `fhevm-chains.config.json`; the generated files that follow from it then need their own sync, which
  `make check` reports.
- `check host-contract-versions`: a contract was upgraded on chain, or the vendored source is behind. This is a
  decision for the user, never a sync: the vendored generation follows the live v0.14.x.
- `check fhetest-deployments`: a block of `fhetest-deployments.json` is wrong. Say which entry and which block.

- check 4: a minimum version is not published. The publish waits for the protocol release, or the pin of
  `npm-manifest.json` goes back to a published version; the user decides. Say which package, which registry and
  which version.
- check 6: the copy follows upstream, never the reverse. Propose the edit of `DebugZamaConfig.sol` from upstream and
  from the registry; when upstream and the registry disagree, the user decides.
- check 8: a destination lacks a release, or holds other bytes than its render. Name the release and the
  destination; the user decides. Never publish, push or tag to fix it.
- check 7: a chain moved past what the code knows, or a test is wrong. Give the failing tests and their output; the
  user decides. Never re-run a failed run to get a pass.
- check 5: list the findings and propose the text of each fix. Edit a README or a CHANGELOG only when the user
  says so.

This skill never publishes, never bumps a version and never creates a tag.
