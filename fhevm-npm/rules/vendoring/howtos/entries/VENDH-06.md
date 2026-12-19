---
id: VENDH-06
tag: DRAFT
group: Copies
title: Re-pin after a Forge change
short: When `foundry.version` changed, write the pinned copies again with the new `forge`, and record their new digests.
fixes:
  - VENDR-02.2
---

1. Run `./fhevm-npm-cli sync vendored`.
2. Run the `bump vendored` command that each of its findings names. On a frozen copy (VENDR-02.4), run it at the
   copy's own `source.tag`, and list each file it changes in `generations.<family>.previous.origin.differs`
   (DISTD-14).
