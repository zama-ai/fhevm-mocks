---
id: LOCKI-08
tag: TODO
group: Code
title: 'A payload node without a file: resolution is matched by name'
severity: critical
short: 'check consumer-lockfiles matches a payload node with no file: resolved to a published package by name, so a downloaded, git or bare-path node passes.'
---

## Gap

`fhevm-npm/base/checks/consumer-lockfiles.ts:279-284` (`payloadFor`) matches every node whose `resolved` does not start with `file:` (a downloaded node, a `git+` URL, a bare path, no `resolved`) to the published package of its name, by version when several share it. Part (1) of I-114 of the shared issues book.

## Fix

Tests fail first on a copy of the real tree with a payload node that has no `resolved`, a `git+ssh:` URL, a bare path to
the previous generation's folder, and the npmjs.com tarball. Then each is a LOCKR-03.1 finding, and the same-name
tie-break by version goes.

Affects LOCKR-03.1.
