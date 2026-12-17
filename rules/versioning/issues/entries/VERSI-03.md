---
id: VERSI-03
tag: TODO
group: Code
title: The expected range is found by name
short: publish check finds the payload a file link resolves to by name, not by folder.
---

## Gap

`expectedRange` (`fhevm-npm/base/publish-check.ts:206-212`) takes the first member with the dependency's name. With
two same-named payloads in two installation roots, a correct range rendered from the second fails, and a wrong one
can pass. Its findings are tagged NR-63 (`:26`, `:267`). This is I-93, and I-112 seen from NR-63, of the shared issues
book.

## Fix

A test with two installation roots holding same-named payloads at different versions fails first. Then
`expectedRange` resolves the link by folder with `linkedPayload` (`fhevm-npm/base/publish-render.ts:139-146`), and the
range findings carry VERSR-03.1.

Affects VERSR-03.1.
