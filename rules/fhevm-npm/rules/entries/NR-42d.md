---
id: NR-42d
tag: HOLD
group: Vendoring
title: Vendored contracts hold the code the chain runs
short: '`source` decides which files a pinned copy has, `deployed` decides their content, and each deployed file equals `source` at its pinned or older release.'
check: script
checked-by: './fhevm-npm-cli sync vendored'
---

The copies of contracts that run on a live chain hold the code that the chain runs. Their entry reads two repositories,
and each one decides one thing:

- `source` decides the file list: which files exist, where, and under which name.
- `deployed` decides the content of each file that it holds. For the host contracts, it is `zama-ai/zama-protocol`, the
  public home of the verified code of the contracts deployed on Ethereum mainnet. Sourcify recompiles that code into
  exactly their bytecode.

A file that `deployed` does not hold keeps the content of `source`. The two empty proxies are such files, because they
are never deployed as an implementation.

For the v14 host contracts, `source` is `zama-ai/fhevm` at `v0.14.7`:

| File                            | In the copies?              | Content from    | Must equal fhevm at             |
| ------------------------------- | --------------------------- | --------------- | ------------------------------- |
| `ACL.sol`                       | yes                         | zama-protocol   | `v0.14.7`                       |
| `InputVerifier.sol`             | yes                         | zama-protocol   | `v0.12.5` (`deployedFromOlder`) |
| `emptyProxy/EmptyUUPSProxy.sol` | yes                         | fhevm `v0.14.7` | not deployed, so not compared   |
| `bridge/HandlesSender.sol`      | no, `exclude` leaves it out | none            | none                            |

InputVerifier was last deployed from fhevm `v0.12.5`, and fhevm changed its text since. The chain still runs the old
text, so the copy holds it, and `deployedFromOlder` records which release that text is.

`deployed.from` holds one folder per deployed contract, and `<folder>/contracts/` holds the files that the contract was
compiled with. A contract deployed long ago keeps old copies of the files it imports, so one file can sit in several
folders at different versions. `sync vendored` picks one copy:

- A contract's own file, `<folder>.sol`, comes from its own folder, because its bytecode was compiled from that copy.
- Any other file comes from the first folder of `deployed.folders` that holds it.
- No file outside `<folder>/contracts/` is read. `addresses/` holds the chain's addresses, and the mock compiles its own.

In `folders`, list the most recently upgraded contracts first.

Each deployed file must equal its file in `source` at `source.commit`, or, for a file listed in `deployedFromOlder`, at
that older release. `sync vendored` formats both sides with `forge fmt`, and fails when:

- `deployed` holds a file that the file list does not have, including a file that `exclude` leaves out;
- a deployed file differs from the release it is compared with;
- a file listed in `deployedFromOlder` is not held by `deployed`, or is missing at that release.

Each failure means that `source.commit`, `folders`, or `deployedFromOlder` is wrong.

In CI, `source` is private and `deployed` is public. When `source` sets `"ci": "digest-only"`, `sync vendored --ci`
reads only `deployed`. It rewrites each copy that differs from `deployed`, then checks the whole folder against the
digest of rule [NR-42a](NR-42a.md). CI does not check the file list, the files that `deployed` does not hold, or the
release that each deployed file equals, and the run prints a note that says so.

```jsonc
// ✅ The v14 host contracts, shortened.
"source": { "repository": "https://github.com/zama-ai/fhevm", "tag": "v0.14.7", "commit": "4322b50…", "from": "host-contracts/contracts", "exclude": ["bridge/HandlesSender.sol", "…"], "digest": "sha256-…", "ci": "digest-only" },
"deployed": { "repository": "https://github.com/zama-ai/zama-protocol", "tag": "main", "commit": "2ad083c…", "from": "contracts/mainnet/ethereum/host-contracts", "folders": ["ACL", "FHEVMExecutor", "…", "InputVerifier", "PauserSet"] },
"deployedFromOlder": [{ "tag": "v0.12.5", "commit": "ac18e49…", "files": ["InputVerifier.sol", "immutable/PauserSet.sol"] }]

// ❌ Without deployedFromOlder, the deployed InputVerifier.sol (from v0.12.5) is compared with v0.14.7, and the sync fails.
```
