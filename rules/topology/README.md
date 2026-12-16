# Topology

What the topology books do not say: how to look things up, where to work, and which rule to read before a change. Terms
are in [definitions/](definitions/README.md) (TOPOD), rules in
[rules/](rules/README.md) (TOPOR).

## Look up

- `./fhevm-npm-cli list-packages`: every entry with its kind. `--discovered`: what git sees (TOPOR-01).
- `./fhevm-npm-cli reg <ID>`: one entry. `reg --sections <ID>` lists its sections: `definition` for a TOPOD, `rule`
  and `check` for a TOPOR.
- `./fhevm-npm-cli path-status <path>`: the package, kind, installation root and dev owner of a path, and whether you
  may edit it. Exit 1: frozen or vendored, the `reason` line says what to do instead. `contains` lines name the
  read-only paths below a folder; `path-status .` lists them all.

## Where to work

- Shipped code and runtime or peer dependencies: `<dev>/pkg/` (`src/`, `package.json`).
- Tests, configuration, scripts, `devDependencies`: the dev owner `<dev>/`.
- Install at the `installation root` that `path-status` prints, never in the package folder. `make install` installs
  every root.
- Run `path-status` before you edit a path. Don't edit a path it reports frozen or vendored.

## Before you change

| Change                                 | Read                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| Add or remove a package                | TOPOR-01, TOPOR-03, TOPOR-04                                                         |
| Add a published package                | TOPOR-05, NR-25                                                                      |
| A `workspaces` list                    | TOPOR-03, NR-67                                                                      |
| Move or rename a package               | TOPOR-01.4, TOPOR-03, TOPOR-05.6; Makefile `DIR_*` and `W_*`                         |
| A dependency                           | NR-21 (`check pinned-dependencies`), the Dependencies group of `../fhevm-npm/rules/` |
| `npm-manifest.json` or its schema      | TOPOR-01, TOPOR-02                                                                   |
| Code in `fhevm-npm/` that reads a path | TOPOR-06, and `checks/TOPOR-06.reviewed.txt`                                         |

## Verify

- `./fhevm-npm-cli check --rule TOPOR-<NN> --root .` for 01, 03, 04, 05. Exit 0 today.
- TOPOR-02 and TOPOR-06: the command above exits 2 and names the script to run instead.
  - Baseline: TOPOR-02 exits 2 on a clean tree (TOPOI-03); TOPOR-06 exits 0.
- No make target runs `check --rule`: run them yourself.
- No check covers the order of `workspaces` (TOPOR-03) or NR-67.
