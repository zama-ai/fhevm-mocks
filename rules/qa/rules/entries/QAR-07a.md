---
id: QAR-07a
tag: GAP
group: Before publishing
title: The version bump is consistent everywhere the version appears
short: Before every publish, every place that carries the version of a released artefact shows the new version, every range between the artefacts of the release points at it, and the size of the bump matches the changes it ships.
check: missing
evidence:
  - 'Gap, loose check: `Makefile:1193` (`version-check`) and `check-doc-versions` cover the manifests, the lockfiles, and the generated version blocks of the docs, but `host-contracts-cleartext/v14/pkg/README.md:3` writes `0.14.0` by hand, and no check reads it.'
---

The version of a release appears in many places besides the manifest: the lockfiles, a version constant in the code,
the README and the guides, the ranges between the packages, the changelog heading, the tag, the GitHub release, the
mirror, and the Solidity package index. One place left at the old version tells users that they run another release,
or makes them install a mix that nobody tested.

QAR-07 says where the version comes from and which artefacts move. This rule says that the bump reaches every place.

## What the rule asks

Before the publish, for each artefact of the release set:

- **Code and manifests:** each `package.json`, each lockfile member, and each version constant that the code exposes,
  as `VERSION` of `StdFhevmVersion.sol`, show the new version. A tool writes them from the source; nobody edits them.
- **Ranges between the artefacts:** each dependency of one artefact of the release on another points at the new
  version, as the publish tools render it, so that the published set installs together.
- **Text:** each README, guide, and doc page shows the new version wherever it means "the current version", through a
  generated block, never by hand. A version that names a past release, as in a changelog entry or a migration note,
  stays as it is.
- **Release names:** the changelog heading, the tag, the GitHub release title, the mirror tag, and the version on the
  Solidity package index are the same string.
- **Size of the bump:** the bump matches what the release ships. A patch release ships fixes; a removal or a break in
  a patch release needs the owner's decision (QAR-06). The minor number is the protocol generation, so it moves only
  with a new generation.

After the bump, a search of the repository for the previous version finds only the places that name a past release.

## Do

- **Do** preview the bump, apply it with the tool of the repository, then run the version checks and the doc-version
  check.
- **Do** search for the previous version string after the bump, and review each hit.
- **Do** move each hand-written version that means "current" into a generated block, in the same change.

## Don't

- **Don't** edit a version by hand in a manifest, a lockfile, or a generated file: the next sync reverts it, and until
  then the release shows two versions.
- **Don't** create the tag or the release under another string than the version the packages carry.
