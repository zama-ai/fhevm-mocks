---
id: QAR-07
tag: GAP
group: Before publishing
title: One version, from one source, for the whole release set
short: The release set is declared, every artefact of it takes its version from one source, and every manifest, lockfile, guide, and README shows that version before the publish.
check: missing
evidence:
  - 'Gap, loose check: `Makefile:1193` (`version-check`) compares each `package.json` with `versions.json`, but a payload that the release does not publish can still carry a version there, and nothing checks the versions shown in the READMEs.'
---

The packages of one release depend on each other at the same version, and users install them together. A package
left behind at the old version, or a guide that shows the old one, gives users a mix that nobody tested.

## What the rule asks

- The release set is declared: which artefacts the release publishes, and which it does not.
- Every artefact of the set takes its version from one source file, and a tool writes it into each manifest and
  lockfile. Nobody edits a version by hand elsewhere.
- Every artefact of the set moves to the new version together, even one whose files did not change, unless the owner
  decides to publish it alone through its own workflow.
- Every place that shows the version agrees with the source, as QAR-07a says.

## Do

- **Do** preview the version change, apply it, then check it, with the tools of the repository.
- **Do** say in the version-bump pull request which checks ran and their result.

## Don't

- **Don't** keep a version in the source file for an artefact that the release does not publish without saying so: it
  reads as published.
- **Don't** bump only the changed packages through a workflow that publishes the whole set: it refuses a version that
  the registry already has, and stops the release.
