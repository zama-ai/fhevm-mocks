# Vendoring

Vendoring is how a package holds copies of files that it cannot take as a dependency: copies of a folder of this
workspace, and copies of a GitHub repository at a commit. Read this page before you edit a copy or the source of one,
move a pin, or delete a copy. Each ID below is one entry: `./fhevm-npm-cli reg <ID>` prints it.

## The model

- **Vendored copy** (VENDD-01): an element of `vendored` in an entry of `npm-manifest.json`. Its folder is `relPath`,
  below the entry; `source` is what it copies; `vendored[].reason` says why the entry holds a copy instead of a
  dependency. Its copy owner declares the script `check:vendored-origin` (VENDR-01.6).
- **Local copy** (VENDD-02): `source` is a folder of the workspace. The copy is the files that `files` lists, each its
  source file after `renamed` and `rewrites`. All the local copies share one `source` (VENDR-01.2).
- **Pinned copy** (VENDD-03): `source` names a `repository`, a folder `from`, a `commit` and a `tag`. The copy is the
  `.sol` files of `from` at `commit`, formatted by `forge fmt`.
- **Deployed tree** (VENDD-05): when a pinned copy has `deployed`, its files take their content from that tree, at
  a commit of its own.
- **Folder digest** (VENDD-04): a pinned copy records the digest of its files in `source.digest`. The copy on disk has
  that digest (VENDR-02.2).
- **One pin per repository and generation** (VENDD-06, VENDR-01.5): the pinned copies of one live generation from the
  same GitHub repository share one `commit` and one `tag`. They move together.
- **A copy whose reason no longer holds is deleted** (VENDR-01.7): the entry then depends on `source` instead.
- The rules: VENDR-01, the declaration; VENDR-02, the copies equal what they copy, decided offline; VENDR-03, a pinned
  copy agrees with upstream at its pin.

## Look up

The data changes: read it from the CLI, never from memory.

- `./fhevm-npm-cli list-vendored`: every copy, one line each, with its source, copy owner and the command that writes
  it. `--local` or `--pinned`: one kind only. `--pins`: per pinned copy, its generation, its pin, and whether the copy
  on disk has its recorded digest.
- `./fhevm-npm-cli path-status <path>`: on a copy, `status: vendored` and a `source:` line; on the source file of a
  local copy, one `copied to:` line per copy.
- `./fhevm-npm-cli reg --list VEND`: the IDs of the vendoring definitions and rules, one per line.
- `./fhevm-npm-cli reg <ID>`: one entry. `reg <ID> --section check`: how its rule is checked.

## Where to work

- Never edit a copy, or type a digest, by hand (VENDR-02). `path-status` exits 1 on a copy: follow its `reason:` line.
- To change a local copy: change its source file, the way that file's own `path-status` says, then run
  `./fhevm-npm-cli sync vendored --local`.
- To move a pin, to move `deployed`, or after a `foundry.version` change: follow VENDR-02, which
  `reg VENDR-02 --section rule` prints. `bump vendored` is the one writer of a pin.
- To move a pin, run the `writer` that `list-vendored --pinned` prints for the copy. It names the generation's folder,
  so every pin of that generation moves together.

## Verify

- Run `./fhevm-npm-cli check --rule VENDR-<NN> --root .` for 01, 02 and 03. Exit 0: the rule holds. Exit 1: each line
  is a finding, under its sub-rule ID. Exit 2: not decided.
- VENDR-03 reads each upstream repository with `gh` and needs `forge` at `foundry.version`. Without them it exits 2,
  as it always does in CI.
- `make check-vendored` runs `check --rule` for VENDR-01 and VENDR-02; run VENDR-03 yourself.
- No command decides VENDR-01.7: follow the Agent part of `reg VENDR-01 --section check`.
- These checks see only the copies that `npm-manifest.json` declares. No vendoring check sees a file copied by hand
  with no `vendored` element.
