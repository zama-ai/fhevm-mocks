---
id: LOCKI-13
tag: TODO
group: Code
title: An aliased node escapes check consumer-lockfiles
severity: high
short: check consumer-lockfiles reads a node's package from its key only, so an aliased payload node escapes it.
---

## Gap

`fhevm-npm/base/checks/consumer-lockfiles.ts:262-265` (`nodeName`) read the package from the key, never from the node's `name`: a node `node_modules/hcc-alias` with `name: @fhevm/host-contracts-cleartext`, resolved to the npmjs.com tarball, passes.

## Fix

A test fails first on that mutant of a copy of the real tree. Then the check reads a node's package as LOCKD-03 does,
`name` first.

Affects LOCKR-03.1, LOCKR-03.2.
