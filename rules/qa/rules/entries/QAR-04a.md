---
id: QAR-04a
tag: VIOLATED
group: Before and after publishing
title: The GitHub release notes are complete, public, and approved
short: The notes of every GitHub release are drafted from the changelogs before the publish, cover every published artefact and every change that breaks a user, follow the rules of public text, are approved by the owner, and, after the publish, are exactly the approved draft.
check: missing
evidence:
  - '`gh release view v0.14.0` shows notes that name the `devnet` group ("in the `devnet` group, `bnb_testnet` is renamed `bsc_testnet`"), which FR-45 keeps out of public text. Fix: the owner edits the notes of v0.14.0; the notes of a release, unlike its tag, can change.'
  - '`CHANGELOG.md:3` has no 0.14.0 entry, although the v0.14.0 notes list its changes, so the notes were not drafted from the changelog. Fix: add the changelog entry, and draft the next notes from it.'
---

The GitHub release is the page that a user reads first when a version comes out, and that tools and announcements
link to. Notes that miss a break leave the user to find it in a failing test. Notes that cite internal names or
private places confuse the user and leak what the team keeps internal.

QAR-04 asks that every change users see is documented, and its do asks for a draft of the notes. This rule says what
the notes hold and how they are checked.

## What the rule asks

Before the publish, the notes are drafted from the changelogs (QAR-04), never from memory or from the commit list:

- **One section per published artefact**, with its name and version, and nothing for an artefact that the release
  does not publish (QAR-07).
- **Every break**, marked as such, with what the user changes; a link to the changelog entry when it holds the code
  before and after.
- **What a user must know to upgrade:** raised dependency floors, the upstream version that the release vendors and
  whether its code changed (QAR-13), the protocol line it runs on, and the accepted deviations from the live stacks
  that affect users (QAR-02).
- **How to install it**, with the channels that carry the release (QAR-10), and only those.
- **Public text only:** no rule ID, no internal name or deployment kept from users, no private repository, no internal
  command, no link that a user cannot open (QAR-14).
- **Consistent with the changelogs:** the notes say nothing that the changelogs do not, and leave out no break that
  they list.

The owner approves the draft before the tag. After the publish, the notes of the GitHub release are compared with the
approved draft, and the links in them are opened.

## Do

- **Do** keep the draft in the repository with the release work, so that the approval and the published notes can be
  compared.
- **Do** fix the notes of an older release when they break these rules: unlike the tag, the notes can change.

## Don't

- **Don't** generate the notes from the commit messages: commits name internal work, and miss the user's view.
- **Don't** publish notes that the owner has not approved.
- **Don't** link to a mirror, a doc page, or a repository that is private.
