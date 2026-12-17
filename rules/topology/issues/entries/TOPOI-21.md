---
id: TOPOI-21
tag: TODO
group: Code
title: The generated relPath is never probed
short: The TOPOR-02 check neither probes nor reads `generated[].relPath`, so TOPOR-02.3 is not decided there and a value off its pattern is reported under TOPOR-02.1.
---

## Gap

`generated[].relPath` is a TOPOD-16 path field: the schema gives it `prefixedRelativePath` by `$ref`, and the loader
checks its form. The check of TOPOR-02 probes, and reads in the manifest, only the path fields of its own list, and
`generated[].relPath` is not in it. A loader that accepts a value its pattern rejects there passes TOPOR-02.3, and a
manifest value off its pattern is reported under TOPOR-02.1, from the schema, not under TOPOR-02.4. A path field added
to the schema later is missed the same way. For the fields it does probe, TOPOR-02.3 tries each path field on one
entry of each kind that holds it, and a path field the manifest holds no instance of is not decided.

## Fix

A test fails first on a loader that accepts `./a/..` for `generated[].relPath`. Then the check probes and reads that
field, and fails on a path field with a `$ref` to a path pattern that its list does not hold.

Affects TOPOR-02.3, TOPOR-02.4.
