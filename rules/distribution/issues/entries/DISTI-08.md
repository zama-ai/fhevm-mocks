---
id: DISTI-08
tag: TODO
group: Code
title: No two-way sync
short: no rendered Git render, no check distribution git-sync, no import.
---

## Gap

No command renders the `rendered` content kind, prints the state of a two-way destination, or imports theirs.
`hardhat-template-v2.ts` runs the other way, from a template into this repository.

## Fix

Render `rendered` from `scaffold.ts`. Add `check distribution git-sync <key>`, which prints the state and checks the
base invariant, owned values and destination-only files; the push through `mirror-<tag>` and a pull request; and
`mirror import` with `base`. Needs DISTI-07.

Affects DISTR-12.1, DISTR-12.2, DISTR-12.3, DISTR-12.4, DISTR-12.5.
