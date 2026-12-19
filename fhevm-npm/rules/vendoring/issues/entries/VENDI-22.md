---
id: VENDI-22
tag: TODO
group: Code
title: No command says which files a deployed tree gives
severity: medium
short: '`path-status` names `source` for every file of a pinned copy, also for a file whose content comes from its deployed tree.'
---

## Gap

The expected content of a file of a VENDD-03 pinned copy comes from its VENDD-05 deployed tree when that tree holds
the file, at the `commit` of a `deployedFromOlder` element when one lists it. `path-status` prints the `source:` line
of `source` at its pin for every file: on `host-contracts-cleartext/v14/pkg/src/contracts/InputVerifier.sol` it names
fhevm at v0.14.7, while the file holds the deployed text, equal to `source` at v0.12.5. A reader who compares the copy
with that line finds a difference and takes it for an edit.

## Fix

A test on such a file fails first; then `path-status` prints a `deployed:` line, `<deployed.repository>
<deployed.commit> <folder>/contracts/<path>`, with the `deployedFromOlder` tag when one lists the file.

Affects VENDD-05.
