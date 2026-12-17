---
id: QAR-14
tag: GAP
group: Before publishing
title: Every published file is reviewed as public before the publish
short: Before every publish, the exact list of files that each artefact ships is compared with what the package means to publish, and every file on it is reviewed as public text, comments and messages included, because everything a package ships is public.
check: missing
evidence:
  - 'Gap, loose check: `Makefile:818` (`check published-files`, NR-52, NR-53) checks that each file of a payload folder is published or excluded on purpose, but reads no content: `foundry/forge-fhevm-std/pkg/src/StdFhevmChains.sol:249` ships a comment that cites a rule, against R-01, and no check fails.'
---

Whatever a package ships is public: anyone can read it on the registry, the mirror, or in their `node_modules`. A
package folder is public as a whole, as `foundry/forge-fhevm-std/pkg/` with its comments, its error messages, and its
private folders: a folder named `_private/` is internal to the API, not hidden from readers. The tests, the scripts,
and the tooling of the repository stay out of the packages, and so out of public view. A file that ships by mistake,
or a public file that says what only the team should read, cannot be taken back once published: a version is
permanent.

## What the rule asks

Before the publish, on the release candidate (QAR-03), for each artefact of the release set:

1. **The list.** Pack the artefact as the publish does, and read the exact list of files it ships, build output and
   rewritten manifests included. Compare it with what the package means to publish: its `files` list, its folders, and
   the previous release (QAR-04). Each added or removed file is explained.
2. **Nothing that must stay internal.** No test, fixture, script, tooling, rule book, planning note, environment file,
   key, token, or local path ships. A string that looks like a credential is traced and recorded, as QAR-14a says.
3. **Every file reviewed as public text.** Every shipped file, private folders included, follows the rules of public
   text: no citation of a rule (R-01), no internal name or deployment that the package keeps from users (FR-45), no
   command of the repository, no internal link, no draft or to-do note. The comments and the error messages count.
4. **The same list everywhere.** The registry, the mirror, and the Solidity package index each ship the files of their
   render of the release commit, as `./fhevm-npm-cli check distribution npm|soldeer|git` decides (DISTR-09 to
   DISTR-11, QAR-10).

The result is recorded with the release: the list of shipped files of each artefact, and who reviewed them.

## Do

- **Do** review the packed artefact, not the folder of the repository: the pack decides what ships.
- **Do** read the diff of the shipped files against the previous release first, then every file that changed.
- **Do** treat a private folder of a package as public text: it ships, and users read it.

## Don't

- **Don't** rely on a folder name or an ignore file to keep a file private: only the list of shipped files proves it.
- **Don't** publish a file you have not read because it is generated or vendored: its comments ship too, so check its
  source instead (QAR-12, QAR-13).
- **Don't** fix a shipped secret by deleting it in the next release: the published version keeps it. Revoke the
  secret at once, and tell the owner.
