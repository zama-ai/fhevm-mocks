---
id: TOPOI-12
tag: TODO
group: Code
title: 'What pack:tarball runs'
short: 'check scripts checks that pack:tarball is set, not what it runs.'
---

## Gap

`check scripts` checks that `pack:tarball` is not empty. A value such as `npm pack` passes, though TOPOR-05.6 asks for
`publish pack <its own key>` and nothing else.

## Fix

Add a test with `npm pack` that fails first, then check the value against the pattern of `TOPOR-05.check.sh`.

Affects TOPOR-05.6.
