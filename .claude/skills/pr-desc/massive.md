# Massive format: several sub-PRs in one

Read [SKILL.md](SKILL.md) and [standard.md](standard.md) first.

## 1. Detect the sub-PRs

Do this pass before writing. A sub-PR is a part that could have been a pull request of its own.

1. **Group by purpose.** One group per product, feature or tool, that you can describe in one sentence. Do not group by file type or by commit. Tests, templates and docs go with the code they cover.
2. **Find what each group depends on**, from the package manifests and the imports. If two groups depend on each other, make them one.
3. **Keep a group only if it could be reviewed and merged alone**, once the groups it depends on are merged, and is useful alone. Otherwise it is a theme, such as the rollback of a feature's own migration: attach it to the group that needs it. You usually judge this by reading: do not write that it was tested unless it was.
4. **Give every changed file to exactly one group.** Write the paths of each group, old and new paths for moved files, and count its files with `git diff -M --name-only "$B" "$H" -- <paths>`. The groups must add up to the total of the PR. A small gap can come from a file moved from one group to another; explain any other gap. Files that every group edits (root manifest, Makefile, lockfile) go in the group of the tooling.
5. **Match the commits to the groups.** For each commit, list the groups its files belong to (`git show --first-parent -M --name-only --format= <commit>`). A commit that touches one group belongs to it; a commit that touches several is mixed. Commits can suggest a group, but they do not define it.
6. **Decide.**
   - One group: stop here and use the [standard format](standard.md).
   - Several groups: show the user the list, with the size and the dependencies of each one, and the order to merge them. If the PR is still open, recommend the real split first. If the split is not possible, or the author does not want it, use the format below.
   - Several small groups (under about 200 lines of production code in all): recommend the split. Otherwise, write one short paragraph per group, as in the small format, instead of the format below.
   - More than about 7 groups: merge the closest ones.

## 2. Write

The visible text still reads in about 5 minutes. What concerns the whole PR stays at the top and is written once: "In short", "What is new" (with the breaking changes), "The core". Then:

1. **"The sub-PRs"**: one sentence, then one small table that fits on a screen. Four short columns: number, sub-PR, what it does in a few words, and "Read", "Skim" or "Separately". Put the "Read" rows first. If one commit holds most of the change, add one sentence: do not review commit by commit.
2. **The guides**. The important parts must stand out without a click:
   - Each "Read" sub-PR gets its own `##` heading, then one compact quote block (`>`) of three lines, with no blank line between them: "**Read** · size in hand-written lines", one or two sentences that say what it is, and "**What to check:**" with the question the reviewer must answer. Below the block, on its own, comes the guide: a `<details>` whose summary is "👉 **Open the guide**: files to read, risks, diff command" (`<b>` for the bold). It must look like something to click.
   - The "Skim" and "Separately" sub-PRs come next and stay compact: one `##` heading for all of them, one sentence, and one collapsed line each. Do not give them the same layout as the important ones. Their size and what to check go at the top of the guide.

   Each guide starts with **Depends on** (names, not numbers). Inside it, use `###` headings, not bold labels:
   - **In short**: the problem it solves, what it does, and what goes wrong if it has a bug. The bigger the sub-PR, the longer this paragraph, up to about 100 words. Never a single line for thousands of lines of code.
   - **Read first**: 2 to 6 links, in order, with one excerpt. For new files, follow "Large new files".
   - **Commits**: the commits that touch only this sub-PR, each as a link with its message, so that it can be reviewed commit by commit. Leave it out if there are none.
   - **Skip**: what can be ignored, and why that is safe.
   - **Risks** of this sub-PR only. Leave it out if there are none.
   - **Its diff**: the command that shows only this sub-PR, because GitHub cannot filter by part: `git diff -M -w <base commit> <head commit> -- <paths>`, with the real commits. Run it before you write it.
3. **"Merge order and commits"**, last: the order to merge the sub-PRs, in one visible sentence. Then, collapsed, the mixed commits, each listed once with the sub-PRs it touches.
   Never leave a heading with only a collapsed line under it: the section looks empty. Put at least one visible sentence first, and a summary that says what is inside.
4. Then, for the whole PR: "Deleted files", "Known limits and risks" (the most serious ones, and those that concern several sub-PRs), and "Verification".

These replace "Review order", "Big blocks explained" and "Skim or skip". Each block must be enough for a reviewer who reads only that sub-PR, and must be reusable as the first draft of a real PR.

Do not number the main sections: the numbers belong to the sub-PRs.

## 3. Check

- Every changed file is in exactly one sub-PR.
- Each diff command was run.
- Every commit, except merges, is listed once.
