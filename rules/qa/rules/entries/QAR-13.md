---
id: QAR-13
tag: GAP
group: Before and after publishing
title: No drift between upstream vendored sources and what is published
short: Before every publish, each vendored copy is compared with its upstream at the commit it declares, file by file, and after the publish each copy inside the published artefacts is the same; no drift is acceptable.
check: missing
evidence:
  - 'Gap, loose check: `npm-manifest.json:358` marks the vendored `host-contracts/contracts` of v14 `"ci": "digest-only"`, so CI compares the copy with a stored digest and never with upstream, and no check reads the copies inside the published artefacts.'
---

The packages ship code copied from other repositories: the host contracts and the Solidity configuration of
`zama-ai/fhevm`, the shared sources of `common-vendored`, and the files generated from them (QAR-12). Users trust that
these copies are what upstream released at the declared version, because the copies stand for the real protocol in
every test. A copy that drifted, by a hand edit, a stale sync, or a wrong pin, makes users test against a protocol that
does not exist. No drift is acceptable, because a test that passes on drifted code proves nothing about the chain.

This rule covers every vendored copy. QAR-12 covers the files generated from them, and QAR-02 covers the upstream
changes after the declared commit.

## What the rule asks

Before the publish, on the release candidate (QAR-03):

1. Each vendored copy declares its upstream: repository, tag, commit, path, and the files it leaves out on purpose.
2. Each copy is compared with its upstream at that commit, file by file, with read access to upstream. A comparison
   with a stored digest does not count: it proves only that the copy did not change since the digest, not that it
   matches upstream. `make check-vendored` runs both halves: the copies are current, and they match their origin.
3. The declared tag and commit agree with each other, and with the `vendoredFrom` field of each package that ships the
   copy.
4. Every transformation between upstream and the copy is declared and reproducible, such as a formatter or a list of
   excluded files. A difference that no declared transformation explains is a drift.

After the publish, each vendored file inside the published artefacts is byte for byte the committed file, and the
release record keeps the upstream commit of each copy.

Any difference stops the release. The fix is a new sync from upstream, or a change of the declared pin, never an edit of
the copy.

## Do

- **Do** run the comparison with upstream locally before every publish, because CI cannot read the private upstream.
- **Do** state in the release notes which upstream version each package vendors, and whether its code changed.
- **Do** declare each file left out of a copy, with its reason.

## Don't

- **Don't** edit a vendored file, not even to format it or to fix a comment: the copy must stay what upstream released.
- **Don't** read a green digest check as proof that a copy matches upstream: it compares the copy with itself.
- **Don't** move a pin to a commit that is not a release tag of the line without the owner's decision.
