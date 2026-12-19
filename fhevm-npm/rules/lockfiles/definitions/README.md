---
kind: definitions
prefix: LOCK
groups:
  Lockfiles: Which lockfiles the repository commits, which are consumer lockfiles, which nodes npm downloads, and what safe-chain refuses.
---

# Lockfiles definitions

The lockfiles rules, `LOCKR-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `LOCKD-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                   | Description                                                                                                                   | Definitions | Full text                           |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------- | ----------------------------------- |
| [Lockfiles](#lockfiles) | Which lockfiles the repository commits, which are consumer lockfiles, which nodes npm downloads, and what safe-chain refuses. | 4           | [lockfiles.md](groups/lockfiles.md) |

## Lockfiles

| ID                                           | Name                       | Aliases | Short definition                                                                                                                                                                                                 | Issues |
| -------------------------------------------- | -------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| [LOCKD-01](entries/LOCKD-01.md) `[STABLE]`   | Committed lockfile         |         | A `package-lock.json` under the workspace root that git tracks, or would track; never a `soldeer.lock` or a `Cargo.lock`.                                                                                        |        |
| [LOCKD-02](entries/LOCKD-02.md) `[STABLE]`   | Consumer lockfile          |         | The `package-lock.json` of a registered consumer that is no member; a registered consumer is a manifest entry that some `consumerTests` lists, whatever its kind.                                                |        |
| [LOCKD-03](entries/LOCKD-03.md) `[STABLE]`   | Downloaded node            |         | A node of a committed lockfile whose `resolved` is an `http:` or `https:` URL; a link, a path, a `file:` or a `git+` node, or one with no `resolved`, is none; also defines the package and version of any node. |        |
| [LOCKD-04](entries/LOCKD-04.md) `[EVOLVING]` | Supply-chain guard refusal |         | A package version that `npm-manifest.json#lockfiles.supplyChainGuard` refuses to install: on its malware list, or published more recently than `minAgeHours` unless `exclusionsEnvVar` lists the package.        |        |

<!-- END GENERATED INDEX -->
