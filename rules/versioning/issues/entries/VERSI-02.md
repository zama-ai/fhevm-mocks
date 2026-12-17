---
id: VERSI-02
tag: TODO
group: Code
title: A lockfile entry with no version is skipped
short: version check skips a lock entry or a consumer pin that records no version.
---

## Gap

`memberEntries` keeps only the lock entries with a `version` (`fhevm-npm/base/version-check.ts:234`), so an entry of
the package's folder with no `version` passes; the `?? 'no version'` at `:96` is unreachable. The same holds for a link
pin of an isolated consumer (`:186`, `fhevm-npm/base/checks/consumer-lockfiles.ts:78`). This is I-92 of the shared
issues book.

## Fix

A test with the field deleted from a lock entry, and from a consumer's pin, fails first. Then an entry or pin without
`version` is a finding.

Affects VERSR-02.2, VERSR-02.4.
