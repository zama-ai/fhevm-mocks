---
id: VENDR-03
tag: GAP
group: Vendoring
short: 'A pinned copy agrees with upstream at its pin: `from` and `exclude` exist, each deployed file equals `source` at its commit or an older one, the recorded digest is the implied one, and each upstream tag names its commit.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - VENDI-09
  - VENDI-10
  - VENDI-11
  - VENDI-12
  - VENDI-13
  - VENDI-14
---

## Rule

Terms: VENDD-03 pinned copy and its pin, VENDD-04 recorded and implied digest, VENDD-05 deployed tree.

Scope: every pinned copy, as `./fhevm-npm-cli list-vendored --pinned --root {param:root}` (planned) lists them. Needs
the upstream repositories and `forge` at `foundry.version`; without them, not decided.

**VENDR-03.1** `from` at `commit` holds `.sol` files outside `exclude`, and each file of `exclude` is a `.sol` file
there.

**VENDR-03.2** Each folder of `deployed.folders` holds `contracts/`. The deployed tree holds no file outside the copy's
files. Each deployed file, formatted, equals the `source` file at `commit`, or at the `commit` of the
`deployedFromOlder` element that lists it. Each file of `deployedFromOlder` is in the deployed tree and exists at that
element's `commit`.

**VENDR-03.3** A recorded digest equals the implied digest.

**VENDR-03.4** Each `tag`, of `source` when present and of each element of `deployedFromOlder`, is an upstream tag
that names its `commit`.

## Check

Script: `./fhevm-npm-cli check --rule VENDR-03 --root {param:root}` (planned), run from the validator's repository.
Each line is one finding, under the sub-rule ID it starts with. Exit 0: VENDR-03 holds. Exit 1: findings. Exit 2: not
decided, as when an upstream cannot be read. Level: TypeScript. Today `sync vendored`, without
`--check`, `--ci` or `--digest`, decides .1 to .3 and writes the copies; with `--ci`, it decides VENDR-02.2 and, for the
deployed files, the content half of .2, and writes too. `bump vendored <key> --tag <its tag> --check` decides .1 to .3
and, for a `source` tag, .4, for the pins of one key, in one line. Nothing decides .4 for `deployedFromOlder`.

Until it exists: `rules/vendoring/checks/VENDR-03.sh {param:root}`, run from the validator's repository. It runs today's
commands, which print the old IDs and check more than VENDR-03; exit 0 proves nothing on the open issues or on what the
`Agent:` part reads.

Agent:

> For each element of `deployedFromOlder` in `{param:root}/npm-manifest.json`, run `git ls-remote <source repository>
refs/tags/<tag> refs/tags/<tag>^{}`: the `^{}` line when there is one, else the plain line, names the commit.
> Report each tag missing upstream or naming another commit than its `commit`, with the key and `relPath`
> (VENDR-03.4). Nothing found: "VENDR-03 holds" for .4.
