---
id: QAR-02
tag: VIOLATED
group: Before publishing
title: The live stacks match the stack the release expects
short: Before every publish, each live protocol stack of the chain table that the release ships matches the stack the release expects, or each difference is a listed deviation with its reason, and the upstream release branch of the line has no change since the last check that nobody reviewed.
check: missing
evidence:
  - '`Makefile:1256` keeps `check-fhevm-chains` out of `check-pre` and `ci`, and it compares the addresses with the registry only, never with the chains. Fix: add a pre-publish check that reads each live stack and the upstream release branch.'
---

A release ships what its authors expect of the live stacks of `mainnet` and `testnet`: addresses, contract versions,
signers, which chain is canonical. A chain upgrades, or lags, on its own schedule, so what is deployed today may
differ from what the release expects. A difference is not always wrong, but it must be known before users depend on
the release.

## What the rule asks

- The expected stack is the stack this release line vendors. It is the reference: a live chain that differs from it is
  a deviation, not a new reference.
- Before the publish, a check reads each host chain of the chain table that the release ships, and compares it with
  the expected stack: each address has code; each host contract reports a version of the vendored line; the proxy
  implementations, the signers and their thresholds, the protocol configuration, and the canonical chain of each group
  are the ones expected.
- Each difference is either fixed, or listed as an accepted deviation: chain, contract, expected value, actual value,
  and the reason it is accepted. An unlisted difference fails the check.
- The check also watches the upstream repository of the protocol, on the release branch of this line only, not on its
  main branch. It stores the last upstream commit it accepted, lists what changed since, and fails on a change to the
  vendored sources, the address and deployment files, or a new release tag, until the owner reviews it.

## Do

- **Do** run the check on the commit you are about to publish, on the day of the publish: a chain can change the day
  before.
- **Do** move the stored upstream commit only with an explicit accept, after reading the change.
- **Do** list each accepted deviation with its reason, and remove it when the chain catches up.

## Don't

- **Don't** accept a deviation without a reason: the next release would carry it without anyone knowing why.
- **Don't** copy the live values into the expectation to make the check pass: the expectation is the vendored stack,
  and a live value copied into it hides the difference the check exists to show.
- **Don't** watch the main branch of the upstream repository for a release line: it carries the next line, and its
  changes do not apply.
