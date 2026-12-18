---
id: GENEI-16
tag: TODO
group: Code
title: A pin missing from the clone is a fix item
short: The reply asks to fix the repository when the clone lacks the pinned commit.
---

## Gap

`check --rule GENER-03` gives a pinned commit, tag or branch that the clone lacks as a "fix" item. The repository is
right; the clone is short of history, and editing the pin would hide it.

## Fix

A test fails first on a clone that lacks `pin.commit`. Then the decider gives that finding as a "report" item that
says to fetch the branch.

Affects GENER-03.3.
