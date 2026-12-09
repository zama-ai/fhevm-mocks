---
id: QAR-06
tag: GAP
group: Before publishing
title: A change to the public surface is the owner's decision
short: Before every publish, each public element that the release adds, removes, or changes is compared with the previous release, and each removal or break in a patch release ships only with the owner's recorded decision.
check: missing
evidence:
  - 'Gap, no check: `Makefile:845` checks that the reference of `@fhevm/forge` matches its tagged API on one commit, but nothing compares that API with the API of the previous release.'
---

Users read a patch release as safe: same features, fixes only. A public element that disappears or changes meaning in
a patch release breaks them on an upgrade they expect to be harmless. The owner decides what is public, and only the
owner can decide that a break is worth it.

## What the rule asks

- Each package declares what is public, in one place that its rule book names, and the declaration matches what the
  package ships.
- Before the publish, the public elements of the candidate are compared with those of the previous release: added,
  removed, and changed elements, a change of behaviour included.
- A removal or a break in a patch release needs the owner's decision, recorded with the reason. Without it, the element
  comes back, or the release waits for the next minor version.
- An addition to the public surface needs the owner's approval too, because a public element is a promise for every
  later release of the line.

## Do

- **Do** list every removed or changed element in the changelog as a break, with the code before and after (QAR-04).
- **Do** keep the declaration of what is public short enough that it cannot drift from the code: a rule, not a hand
  copy of the file list.

## Don't

- **Don't** make an element public, or remove one, as a side effect of another change: it is a decision of its own.
- **Don't** treat a file that users import as private only because its folder says so: if a known downstream project
  imports it (QAR-01), its removal is a break for that project.
