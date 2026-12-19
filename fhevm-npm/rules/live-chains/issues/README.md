---
kind: issues
prefix: LIVE
next-id: 7
groups:
  Code: Each issue is a change to the code repository, and a new or tighter check fails first.
  Books: Each issue is a change to another rule book, made when that book moves to a new area.
---

# Live chains issues

The open work on the checks of the live chains rules. A rule that an issue affects lists the issue in its `issues`
field, and the issue names the sub-rules it affects.

When an issue is closed, remove its ID from the `issues` field of each rule it affects, then retire it.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `LIVEI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group           | Description                                                                            | Issues | Full text                   |
| --------------- | -------------------------------------------------------------------------------------- | ------ | --------------------------- |
| [Code](#code)   | Each issue is a change to the code repository, and a new or tighter check fails first. | 5      | [code.md](groups/code.md)   |
| [Books](#books) | Each issue is a change to another rule book, made when that book moves to a new area.  | 1      | [books.md](groups/books.md) |

## Code

| ID                                       | Issue                                                                                        | Severity | Short issue                                                                                                                                          | Old number |
| ---------------------------------------- | -------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [LIVEI-01](entries/LIVEI-01.md) `[TODO]` | Hand-written deployed-address copies are unchecked                                           | critical | `DebugZamaConfig.sol` and `hardhat/v2/e2e/test/sepolia/addresses.ts` hold deployed addresses that no check compares with `fhevm-chains.config.json`. |            |
| [LIVEI-03](entries/LIVEI-03.md) `[TODO]` | check forge-std-chains omits FhevmPrivateGroups.sol, reference tables, and defaultFhevmGroup | high     | `Makefile` `check-std-fhevm-chains` checks extra generated Solidity/doc faces that `fhevm-npm` does not check.                                       |            |
| [LIVEI-04](entries/LIVEI-04.md) `[TODO]` | FHETestFixtures.sol parity is not decided by check --rule LIVER-03                           | high     | `make check-fhetest-fixtures` checks `FHETestFixtures.sol` against `fhetest-deployments.json`, outside `fhevm-npm`.                                  |            |
| [LIVEI-05](entries/LIVEI-05.md) `[TODO]` | host-contract-versions checks a hardcoded host list instead of fhevm-chains.config.json      | high     | `LIVE_HOSTS` in `host-contract-versions.ts` is hardcoded, so a newly added mainnet or testnet host is skipped.                                       |            |
| [LIVEI-06](entries/LIVEI-06.md) `[TODO]` | Regenerating Solidity chain tables has no fhevm-npm-cli command                              | medium   | `LIVEH-02` invokes `make generate` because `fhevm-npm` has no command to regenerate the Solidity chain tables.                                       |            |

## Books

| ID                                       | Issue                                                         | Severity | Short issue                                                                    | Old number |
| ---------------------------------------- | ------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------ | ---------- |
| [LIVEI-02](entries/LIVEI-02.md) `[TODO]` | Keeping devnet out of the published table overlaps with FR-45 | low      | Both `LIVER-02.2` and `FR-45` forbid `devnet` entries in `StdFhevmChains.sol`. |            |

<!-- END GENERATED INDEX -->
