---
id: VENDI-19
tag: TODO
group: Code
title: Copies of two entries can overlap unseen
severity: high
short: A file in a copy of one entry and a copy of another entry, or a copy under another entry's pinned copy, gets no finding.
---

## Gap

VENDR-01.1 forbids two copies of one entry that share a file. Across entries, nothing compares them: a second local
copy on a dev entry that writes a file a copy of its published package already writes, or a local copy under another
entry's pinned `relPath`, passes `check --rule VENDR-01`; only VENDR-02 fails later, on the content.

## Fix

A test with two entries whose copies share one file fails first; then VENDR-01.1 reads "of one entry or of two", and
its check compares the files of every copy of the workspace.

Affects VENDR-01.1.
