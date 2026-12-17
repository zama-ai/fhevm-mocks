---
id: VENDI-07
tag: TODO
group: Code
title: The writers of VENDR-02 fail on a missing folder or a partial bump
short: sync vendored never creates a missing destination folder; bump vendored writes the manifest before the sync.
---

## Gap

A writing `sync vendored` or `bump vendored` never creates a missing destination folder
(`base/sync-vendored.ts:159-161`). `bump vendored` writes the manifest (`base/bump-vendored.ts:139`) before the sync
(`:158`): a sync finding leaves the new pin with the old copies. `editPinnedSources` finds `"source": { … }` by a regex
(`:267`): a `}` in a string, or another `source` object, makes it throw.

## Fix

A test for each case fails first; then the writers create the folder, write the manifest only after the sync passes,
and edit the source by its JSON position.

Affects VENDR-02.1, VENDR-02.2.
