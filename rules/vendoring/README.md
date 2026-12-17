# Vendoring

Vendoring is how a package holds copies of files that it cannot take as a dependency: copies of a folder of this
workspace, and copies of a GitHub repository at a commit. Read this page before you edit a copy or the source of one,
move a pin, or delete a copy. Each ID below is one book item: `./fhevm-npm-cli reg <ID>` prints it.

## The model

- **Vendored copy** (VENDD-01): an element of `vendored` in an entry of `npm-manifest.json`. Its folder is `relPath`,
  below the entry; `source` is what it copies; `vendored[].reason` says why the entry holds a copy instead of a
  dependency. Its copy owner declares the script `check:vendored-origin` (VENDR-01.6). Its writer is the command
  `list-vendored` prints after `writer`.
- **Local copy** (VENDD-02): `source` is a folder of the workspace. The copy is the files that `files` lists, each its
  source file after `renamed` and `rewrites`. All the local copies share one `source` (VENDR-01.2).
- **Pinned copy** (VENDD-03): `source` names a `repository`, a folder `from`, a `commit` and an optional `tag`. The copy
  is the `.sol` files of `source.from` at `source.commit`, minus `source.exclude`, formatted by `forge fmt`.
- **Deployed tree** (VENDD-05): when a pinned copy has `deployed`, the files that tree holds take their content from
  it, at a commit of its own.
- **Folder digest** (VENDD-04): a pinned copy records the digest of its files in `source.digest`. The copy on disk has
  that digest (VENDR-02.2).
- **One `source.commit` per repository and generation** (VENDD-06, VENDR-01.5): the pinned copies of one ND-02 live
  generation, as `npm-manifest.json#generations` names it, from the same GitHub repository share one `source.commit`,
  and one `source.tag` where both carry one. They move together. A copy outside a generation (`generation none` in
  `list-vendored --pins`) is not compared.
- **A copy in a previous generation is frozen** (VENDR-02.4): its pin does not move on this branch.
- **A copy whose reason no longer holds is deleted** (VENDR-01.7).
- The rules: VENDR-01, the declaration; VENDR-02, the copies equal what they copy and are never edited by hand;
  VENDR-03, a pinned copy agrees with its upstream at its pin. NR-42a and NR-42d in rules/fhevm-npm state the same
  until they are retired; VENDR prevails.

## Look up

The data changes: read it from the CLI, never from memory.

- `./fhevm-npm-cli list-vendored`: every copy, one line each, with its source, copy owner and writer. `--local` or
  `--pinned`: one kind only. `--pins`: per pinned copy, its generation, its pin, and whether the copy on disk has its
  recorded digest.
- `./fhevm-npm-cli path-status <path>`: on a file of a copy, and on the folder of a pinned copy, `status: vendored`, or
  `status: frozen` in a previous generation, exit 1, and a `source:` line. The folder of a local copy is not the copy:
  it prints a `contains:` line and no `source:` line. On the source file of a local copy, one `copied to:` line per
  copy.
- `./fhevm-npm-cli reg --list VEND`: the definitions and rules; `reg --list VENDI`: the issues, the open ones listed in
  each rule's `issues`.
- `./fhevm-npm-cli reg <ID>`: one item. `reg <ID> --section check`: how its rule is checked.

## Where to work

- Never edit a copy, or type a digest, by hand (VENDR-02.3). On a copy, `path-status` exits 1: when it prints
  `status: frozen`, stop there; to undo an edit, follow VENDR-02, not the `reason:` line.
- To change a local copy: change its source file, the way that file's own `path-status` says, then run
  `./fhevm-npm-cli sync vendored --local`, which writes every local copy. If a `copied to:` line of that file, or of
  the file generated from it, names a frozen copy, follow VENDR-02 first.
- To undo an edit of a copy, to move a pin or `deployed`, or after a `foundry.version` change: follow VENDR-02, which
  `reg VENDR-02 --section rule` prints. To move a pin, run the `writer` that `list-vendored --pinned` prints for the
  copy, with `--check` first: it moves the pins of one repository under the folder it names.
- After a pin move, read the diff and the checklist in the generation's `README.md`, commit, then run `make ci`, which
  needs a clean tree: the copies changed, the code that wraps them did not.
- To delete a copy (VENDR-01.7, no tested recipe yet: VENDI-17): remove its `vendored` element, and the `vendored` key
  with the last one, and its files; depend on the package that ships `source` instead; remove `fhevm.vendoredFrom` for
  a pinned copy (VENDR-01.4), and `check:vendored-origin` when the copy owner has no copy left (VENDR-01.6). To add a
  copy: no tested recipe yet (VENDI-17).

## Verify

- Run `./fhevm-npm-cli check --rule VENDR-<NN> --root .` for 01, 02 and 03. Exit 0: the rule holds, except the cases
  its open issues name. Exit 1: each line is a finding, under its sub-rule ID. Exit 2: not decided.
- VENDR-03 reads each upstream tree with `gh`, or from the download cache of an earlier run, and each tag with
  `git ls-remote`, and needs `forge` at `foundry.version`. Without them it exits 2.
- `make check-vendored` runs `sync vendored --check`, `check vendored-origin`, and `check --rule` for VENDR-01 and
  VENDR-02; run VENDR-03 yourself. `make ci` does not run it. CI runs `sync vendored --ci` and `check vendored-origin`,
  never `check --rule`.
- After a change that reaches a frozen copy: commit, then run `./fhevm-npm-cli check generation-parity` (NR-27). It
  reads `HEAD`; no `check --rule VENDR-<NN>` sees it (VENDI-20).
- No command decides VENDR-01.7: follow the Agent part of `reg VENDR-01 --section check`.
- These checks see only the copies that `npm-manifest.json` declares (VENDI-16).
