---
id: GENEI-15
tag: TODO
group: Code
title: A family with no previous generation is a fix item
short: The reply asks an agent to fix a missing previous, which only the user can choose.
---

## Gap

`check --rule GENER-01` gives a family with no `previous` as a "fix" item. Naming a previous generation is part of a
rotation, which an agent makes only when the user asks (GENER-05.1), so the agent cannot fix it.

## Fix

A test fails first on a family with no `previous`. Then the decider gives that finding as a "stop" item; an unknown
key stays a "fix" item.

Affects GENER-01.1.
