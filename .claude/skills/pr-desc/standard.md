# Standard format: medium and large PRs

Read [SKILL.md](SKILL.md) first: it holds the survey, the types, the link rules and the final checks. The massive format reuses the sections of this file.

## Survey further

- Count the tests too, apart from the production code.
- Separate hand-written code from copied or generated files: the reviewer reads the source, not its copies.
- For each deleted file, read the old version (`git show "${B}:<path>"`) and find where its content went. Say "moved" only after comparing the contents; the same name or line count is not proof.
- If the PR moves files: on a large PR, GitHub stops detecting moved files and shows them as deleted and added. Compare the renames git finds (the `R` lines above) with the ones GitHub shows: `gh api --paginate "repos/<owner>/<repo>/pulls/<n>/files?per_page=100" --jq '.[] | select(.status == "renamed") | .filename' | wc -l`. The PR must already exist, and the API lists at most 3,000 files.

## Sections

Aim for a description read in about 5 minutes: about 700 words for a medium PR, and 1,000 for a large one (more than about 1,000 lines of production code). Count the excerpts and tables, not the URLs. If it is longer, cut first the test details, then the file maps, then the minor items of "What is new". Never cut a risk or a breaking change to save words. Do not list every file, and do not give every change the same weight. Use these headings, in this order, at the top level (`#`), with `##` and `###` below them. Do not number them. Leave out a section that has nothing to say. A PR of less than about 500 production lines rarely needs more than five or six of them.

1. **In short.** The problem and what the PR does about it, in 3 to 5 plain sentences. For a fix, include the evidence: the error, the failing run, the PR that caused it. Define any project term a reviewer from another team would not know. End with the real size, for example: `51 files, +5211. About 1,700 lines are production code; the rest is mostly tests and mocks.`
2. **What is new.** What users, operators or callers can do or will see that they could not before. Behaviour, not files. Include migrations, new settings and breaking changes. Breaking changes go at the end of this section, under a `###` heading that names who is affected. A migration gets its own `###` heading too, with numbered steps: migrate, deploy, roll back. Take the upgrade path from the versions really in use, not only from a document that may be out of date. Say whether the change reaches users, and through which package, service or image.
3. **The core.** The 1 to 3 places where the PR is decided. For each: a link to the exact lines, a short excerpt (15 lines at most, trimmed with `// …`), and why it is written this way. Trivial changes to critical code, such as a comment in a published file, get one line at the end of this section.
4. **Review order.** A numbered path, 3 to 7 steps, from the idea to its consequences, with the critical code first (SKILL.md, section 1). Each step has a link and what to understand or check there. A reviewer who stops after step 3 should already have the main lines. Do not explain again what "The core" explains: name the part ("The core, part 1") and say only what to check. If the path would only repeat the core, leave this section out, and put "The core" in reading order.
5. **Big blocks explained.** Every large file or block that was added, rewritten or removed, unless another section already explains it: its role, why it is that big, and before → after when it replaces something. A table works well. Include large blocks removed from a file that stays. For a new file, follow "Large new files" below.
6. **Deleted files.** Hand-written files only; one line is enough for generated ones. For each file, or group of files: what it contained, why it goes, and where its content is now (moved to, replaced by, or dropped). When GitHub shows moved files as deleted, say so first, with both counts, and give the command that shows the real changes: `git diff -M -w <base commit> <head commit>`.
7. **Skim or skip.** Never critical code. Tests, mocks, lockfiles, copied or generated code, renames, formatting: one line per group. Say what the tests cover, not how. Name any test worth reading as documentation.
8. **Known limits and risks.** What the PR does not solve, and where the reviewer should look hardest. Look for the risks yourself, the author may not have seen them: old and new versions running together during a deployment, a new test that CI does not run, a dependency that is down.
9. **Verification.** One visible sentence with the result and what was not run. Then, only if there is more, a `<details>` block with the commands, counts and run links.
10. **After merge, check that:** (optional) a checklist for behaviour that can only be seen after the merge.

## Large new files

A new file of more than about 200 lines reaches the reviewer as one block, with no diff to guide them. Give:

1. **Origin.** Is it really new, or moved, split, copied, generated or adapted from another file? If it has an original, link to it and describe only the differences.
2. **What to read.** How many lines matter once types, comments, tests and boilerplate are set aside.
3. **Entry point.** The function to read first and the code that calls it, both linked.
4. **Map of the file.** 3 to 6 line ranges, each with a link and one sentence.
5. **Key excerpt.** 15 lines at most, unless "The core" already shows it.

When several new files work together, do not write one map per file: follow one call path through them, with a link at each step.

## Check

- The reader knows what to read first, what to skip, and what each deleted file was.
- Each part of "The core" has an excerpt, unless one sentence says it better.
- No two sections explain the same lines.
