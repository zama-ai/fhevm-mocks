---
id: QAR-04b
tag: GAP
group: Before publishing
title: The changelog has one entry per stable version, and none for a prerelease
short: The root CHANGELOG.md has one entry for every stable version x.y.z that reaches npm, newest first, and no entry, heading, or mention of any prerelease x.y.z-*; each entry covers every change since the previous stable version, with one section per published package, its breaks marked, and only text that stays true after later releases.
check: missing
evidence:
  - 'No check reads `CHANGELOG.md`: three stable versions (0.13.0, 0.13.1, 0.14.0) were missing from it until 2026-12-10, it held a prerelease entry (0.13.0-0), and its headings named npm dist-tags, one of which (`alpha`) had already moved. Fix: a check that compares the `##` headings with the stable versions npm has, and refuses a heading or a version of the form `x.y.z-*`.'
---

QAR-04 says what goes into the changelog: every change that users see. This rule says how the changelog is laid
out, so that a user finds a version, sees what it changed in the package they use, and can trust an old entry years
later.

## What the rule asks

- **One file.** The root `CHANGELOG.md` holds every release of the repository. A package that keeps its own changelog,
  as `@fhevm/forge` does in its docs, holds the detail of its own entries, with the code before and after; the root
  entry of that package then links to it.
- **Stable versions only.** The changelog has one entry for each stable version `x.y.z` that npm has, newest first, even
  when the version changed nothing but its number: the entry then says so.
- **No prerelease, ever.** A version of the form `x.y.z-*`, as `0.13.0-0`, `0.13.0-1` or `0.14.1-rc.1`, gets no entry,
  no heading, and no mention anywhere in the changelog: not in the text, not in a link, not in an install command.
  What a prerelease changed goes into the entry of the stable version that follows it.
- **Each entry covers the whole step** from the previous stable version: every change since `x.y.(z-1)`, or since the
  last stable version of the previous line, whatever prereleases came between.
- **The heading** is `## x.y.z`, the version that the packages carry, as the tag has it without its `v`. A few words
  may follow when they stay true, as "first stable release of generation v13".
- **One section per published package**, `### <package>@x.y.z`, and none for a package that the version does not
  publish. Packages that change in the same way may share one section that names them all.
- **Breaks first-class:** each break starts with `**Breaking:**` and says what the user changes, with the code before
  and after or a link to the package changelog that holds it. A version with breaks across packages may add a
  `### Breaking` section.
- **The end of the entry:** `### Upgrade` when the user runs more than a version bump, `### Unchanged` when the user
  needs to know what stayed (dependency floors, compiler, EVM version), and `### Npmjs` with one link per published
  package at that version.
- **Text that stays true.** An entry describes the version as it was published. Nothing in it depends on what happens
  later: no npm dist-tag, no "latest", no "current", no "now" that a later release makes false.
- **Public text only** (QAR-14): no rule ID, no internal name or deployment kept from users, no private link, and
  nothing that changed only the repository, as CI or internal tooling.

## Do

- **Do** write the entry before the publish of the stable version, from the compared artefacts of the previous stable
  version and the candidate (QAR-04), then draft the release notes from it (QAR-04a).
- **Do** fold what each prerelease changed into the next stable entry, written as a change from the previous stable
  version, not as a change from the prerelease.
  - Not OK: "Changes since `0.13.0-1`: the README is rewritten."
  - OK: under `## 0.13.0`, "`@fhevm/forge` — new package", with everything a user of `0.4.x` needs.
- **Do** fix an old entry when it is wrong, and only then. An old entry is history: it is not rewritten in the style of
  a later one.
- **Do** name the packages, functions and files as users write them, in code spans.

## Don't

- **Don't** add an entry, a heading, a section, or a link for a version `x.y.z-*`.
  - Not OK: "## 0.13.0-1 — prerelease".
  - Not OK: "Install prereleases by exact version", or a link to `https://www.npmjs.com/package/@fhevm/forge/v/0.13.0-1`.
- **Don't** name an npm dist-tag in a heading or as an install hint. The tag moves; the entry stays.
  - Not OK: "## 0.14.0 — stable (npm `latest` tag)": false on the day 0.14.1 is published.
  - OK: "## 0.14.0".
- **Don't** copy the commit list or the GitHub release notes into the entry. The notes come from the changelog, not the
  other way round.
- **Don't** leave out a stable version because nothing changed in it.
