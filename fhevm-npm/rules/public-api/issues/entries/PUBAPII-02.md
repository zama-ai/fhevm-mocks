---
id: PUBAPII-02
tag: TODO
group: Public API
title: Example region check accepts non-test regions and string-literal matches
severity: medium
short: The PUBAPIR-02.1 check does not require `function test…(` in a region or strip string literals when matching the item name.
---

## Gap

The PUBAPIR-02.1 check accepts a PUBAPID-02 example region containing no `function test…(` (such as a helper or abstract
contract) and counts occurrences of the item name inside string literals.

Affects PUBAPIR-02.
