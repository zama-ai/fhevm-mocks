---
id: QAR-11
tag: VIOLATED
group: Before and after publishing
title: The documentation reaches its final destination with the release
short: The documentation of a release is prepared for its final public destination before the publish, and is there, current, after it; a page that still describes an older product is fixed or removed.
check: missing
evidence:
  - '`foundry/forge-fhevm-std/docs/export-map.json:2` targets `docs/solidity-guides` of the public documentation, and no tool of the repository writes those pages. Fix: add the export, or record that the release ships without them.'
---

The documentation that users read is the published site, not the preview of the repository. A release whose pages
stay in the repository, while the public site still describes an older product, sends users the wrong way.

## What the rule asks

- Each package declares where its documentation is published.
- Before the publish, the pages of the release are prepared for that destination, with a change ready for its
  repository, and each new page has a target.
- After the publish, the destination shows the pages of the release. A page there that describes an older product is
  fixed or removed in the same change.
- When a release ships without its public pages, the owner records it, and the next release carries them.

## Do

- **Do** check the destination itself, not only the preview of the repository.
- **Do** plan the change to the destination early: it is another repository, with its own review.

## Don't

- **Don't** link users to a page of the destination that no longer matches the release.
