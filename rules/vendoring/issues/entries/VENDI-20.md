---
id: VENDI-20
tag: TODO
group: Code
title: The writers do not stop at a previous generation
short: '`bump vendored` moves a pin under a previous generation, and `path-status` marks no `copied to:` line that reaches one.'
---

## Gap

A copy inside a previous ND-02 live generation is frozen (R-04, NR-27). `list-vendored --pinned` prints
`bump vendored <previous generation>` as its `writer`, and `bump vendored` moves it. The `path-status` `copied to:`
lines of a source file name a copy in a previous generation like any other, with exit 0, and `sync vendored --local`
rewrites it. A frozen copy is also reached through a generated source: `path-status cleartext-config.json` prints
no `copied to:` line, yet `make generate` turns it into `common-vendored/src/cleartext-config-v13.ts`, which a frozen
copy takes. The `bump-vendored` example in the `Makefile` names `<vN-1>`, and the second `reason:` line of
`path-status` on a frozen pinned copy names `bump vendored <previous generation>`. No `check --rule VENDR-0N` sees a
write to a frozen copy; `check generation-parity` sees it once committed.

## Fix

Tests fail first, then: `bump vendored` refuses a `<prefix>` at or under `generations.<family>.previous.path`;
`list-vendored` prints no `writer` for such a copy; the `path-status` `copied to:` line of such a copy says it is
frozen, and `path-status` exits 1 on that source file and on the file it is generated from; `path-status` prints no
`bump vendored` line on a frozen copy; the `Makefile` example names `<vN>`.

Affects VENDR-02.4.
