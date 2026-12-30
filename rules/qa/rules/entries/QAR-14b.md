---
id: QAR-14b
tag: GAP
group: Before publishing
title: The credential scan is an automated check
short: The scan of QAR-14a is a script of the repository that runs on every pull request and on the packed artefacts before every publish, reads its accepted exceptions from one data file, and fails on any credential that is not on that list.
check: script
checked-by: './fhevm-npm-cli check secrets'
evidence:
  - 'Gap, loose check: `make check-pre` runs `check secrets` on the files of the repository, but nothing runs it on the packed artefacts before a publish. Fix: run it on each tarball in `publish rehearse`.'
---

A scan done by hand depends on the reviewer: it is skipped under pressure, and two reviewers search for different
shapes. A credential that ships is public for good (QAR-14a), so the scan must run every time, the same way, with no
one to remember it.

## What the rule asks

- **A command.** The scan is a check of `fhevm-npm-cli`, with a `make` target, as the other checks of the repository.
- **What it reads.** Every file that each artefact ships, as the pack decides, generated and vendored files included,
  and the doc pages that the release publishes.
- **What it looks for.** The shapes of QAR-14a: a key or a token inside a URL, a private key, a mnemonic, an API token,
  a password, an environment entry. The patterns are part of the check, and a new shape is added to them, not handled
  by hand.
- **The exceptions.** One data file of the repository holds the accepted exceptions, each with its value, where it
  ships, its origin, and its reason. The check reads that file; the table of QAR-14a then points to it, so that the two
  never disagree. Only the owner adds an entry.
- **When it runs.** On every pull request, on the files of the repository, because it is fast and needs no network.
  Before every publish, on the packed artefacts, as part of the rehearsal of the publish.
- **What it reports.** For each hit: the file, the line, the shape, and whether it is an accepted exception. It fails
  on a hit that is not on the list, and on an entry of the list that matches nothing any more, so that the list stays
  current.
- **Proved.** The check is shown failing on a credential planted in a shipped file before it is trusted, and it answers
  the proof of its rule, so that QAR-14a and this rule can move to `check: script`.

## Do

- **Do** keep the patterns broad, and accept a false positive through the exceptions list with its reason.
- **Do** run the check on the packed artefacts, not only on the folders: the pack decides what ships.

## Don't

- **Don't** silence a hit by narrowing a pattern: add an exception with its reason, or remove the credential.
- **Don't** keep a second list of exceptions anywhere else: two lists drift, and the check reads only one.
