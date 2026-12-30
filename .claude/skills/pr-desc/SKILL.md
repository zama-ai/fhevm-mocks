---
name: pr-desc
description: Write or rewrite the description (body) of a pull request as a reading guide for a human reviewer - what changes and why, the core of the change, the order to read it in, what each big block and deleted file is, and what to skip. Use for /pr-desc, when asked to write, improve or review a PR description, and each time you open a PR. When the repository has its own rules (this-repo.md), it also lists the code that a human must review and suggests a cut into two PRs when that code can be isolated. It only writes the text, it does not push or open the PR.
---

# Write a PR description

The description is a **guide for a human reviewer**. It sits between the raw diff and a one-line summary: it says what changes and why, where the important lines are, and what can be skipped. Its length follows the size of the change.

This file, [standard.md](standard.md) and [massive.md](massive.md) apply to any repository. **If there is a file `this-repo.md` in the folder of this skill, read it now, before section 1**: it holds what is specific to the repository that contains the skill, such as the code that a human must review. Where they differ, it wins. Ignore it when the PR is in another repository.

It covers the content of the change only: no issue, ticket or planning reference. Do not push, open a PR or edit one on GitHub unless the user asks for it.

## 1. Survey the change

Work from the full diff and commit list, not from the last commit alone. Set the two commits first; every command of this skill uses them.

```bash
# No PR yet. <base> is the branch the PR targets.
git fetch origin
H=$(git rev-parse HEAD); B=$(git merge-base origin/<base> "$H")

# The PR exists. Use its own commits: the base branch has moved if the PR is merged.
gh api repos/<owner>/<repo>/pulls/<n> --jq '.base.ref, .base.sha, .head.sha, .head.repo.full_name, .merged'
git fetch origin <base.sha> pull/<n>/head
H=<head.sha>; B=$(git merge-base <base.sha> "$H")
```

```bash
git log --oneline "$B..$H"
git diff -M --shortstat "$B" "$H"
# With more than a few files: the biggest ones, then the deleted and renamed ones.
git diff -M --numstat "$B" "$H" | awk '{print $1+$2 "\t" $0}' | sort -rn | head -40
git diff -M --name-status "$B" "$H" | grep -E '^(D|R)'
```

Count the **production code**: the added hand-written lines, comments included. Leave out tests (also the ones inside a source file), docs, lockfiles, and copied or generated files. A PR that mostly deletes is sized by what the reviewer must check: where the deleted content went, and what used it.

Find the **critical code**: what is published or deployed, and so reaches people outside the team. It is reviewed first and never listed as something to skip. `this-repo.md` says where it is. Without that file, look at what its packages, images and contracts are built from. When most of the PR is critical, rank it by what a bug would cost: funds, secrets or data first, then a wrong result, then an outage.

Read the code itself before writing about it.

**Check how it was tested.** Read the CI results of the head commit, and check that CI really runs the new tests: a test can exist and be in no workflow. Name the source of each result: "CI passed", "the commit message says", "I ran". Never present as checked what you only read in a commit message. A run from after the merge is good evidence too, if you say that it is one.

```bash
gh api --paginate "repos/<owner>/<repo>/commits/$H/check-runs" --jq '.check_runs[] | [.id, .conclusion, .name] | @tsv'
gh run view --repo <owner>/<repo> --job <id> --log | grep -E '<new test name>|test result|tests run|passed|failed|skipped'
```

## 2. Decide the size, and read the file for it

| Size | When | Format |
| --- | --- | --- |
| **Small** | One purpose, under about 200 lines of production code. Also a change of any length that is mechanical: version bump, lockfile, generated files | Section 3 below. Read no other file |
| **Medium or large** | Everything else, such as several fixes in the same area, or one large feature | **Read [standard.md](standard.md) now**, before writing |
| **Massive** | Several purposes that have nothing to do with each other: several products, features or tools | **Read [standard.md](standard.md), then [massive.md](massive.md) now**, before writing. The second one looks for sub-PRs, and may send you back to the standard format |

The purposes decide, not the line count: one feature of 2,000 lines is large, not massive. If you are not sure that a PR of more than about 1,000 lines has one purpose, treat it as massive.

For a docs-only PR, count the lines of prose that a reviewer must read, instead of production code.

Then identify the type, from the diff and not from the title. A PR can have several types. At every size, the description must show:

| Type | What to show |
| --- | --- |
| Fix | The bug, its cause, the fixed lines, and whether the bug was ever released: look for the faulty code in the release tags (`git show "<tag>:<path>"`) |
| Feature | The entry point, and the path through the code |
| Refactor | Old → new, and the proof that the behaviour is unchanged |
| Breaking change | Who is affected, their code before and after, and the dependencies they must now install (compare `dependencies` and `peerDependencies` in the published `package.json`) |
| Migration or operations | The order to deploy, what happens while the old and new versions run together, and how to roll back |
| Security | Who could do what before, what is now refused, and what is still not covered |
| Re-enable or revert | Why it was off or added, and what has changed since |
| Docs | What a reader learns or is told differently now, and what was wrong before |
| Dependencies, CI or generated files | What triggered the change, and the few hand-written lines |

## 3. Small PR

No heading. The length follows the diff: 1 to 3 sentences for about 10 changed lines, up to about 150 words for 200 (URLs not counted). In this order, and only what applies:

1. What was wrong or missing, and what the PR does about it. Say it if the change touches critical code. If it does not, say nothing.
2. A link to the lines that matter. Add a short excerpt only if it is clearer than a sentence.
3. What could break or needs attention, only if there is something.
4. How it was tested, in one line, with the source. Say so if it was not, or if CI does not run the new test.

A small breaking change still shows the code before and after. Do not add the size, a list of files, a reading order or a list of what to skip: the reviewer sees the whole diff at once.

## 4. Link to the code

- Every file or folder named in the text is a link, in tables too, the first time it appears. A short label is enough when the same change is made in several places: `[v2](…), [v3](…)`. For a group of files with nothing to read, link to their folder.
- A CI result links to its run.
- A deleted or moved file has two links: its old version, on the merge base commit, and its replacement. If nothing replaces it, say so.
- Copy excerpts from the code, 15 lines at most. Mark every cut with `// …`.

Links are permalinks on the head commit of the PR, so they still point to the right lines after later commits: `https://github.com/<head owner>/<repo>/blob/<head commit>/<path>#L<a>-L<b>`. For a folder, use `/tree/` instead of `/blob/`. Take the line numbers from that commit and check each one. If the head changes before the push, redo the links. They open only once the commit is pushed; say so when you show the description.

Use full PR references (`<owner>/<repo>#<n>`) or URLs, never a bare `#<n>` when the PR is in another repository.

## 5. Check before showing it

- Someone who has not seen the code can answer, from the description alone: what changes, why, and where the important lines are.
- If the PR touches critical code, the reader learns it from the first lines.
- Every claim comes from code you read, not from a file name or a commit message.
- Each "you can skip this, a check covers it" is true: you read the check and know what it compares, for example with the real source or only with a digest stored in the same PR. If the check is weaker than the claim, compare the files yourself, or say so.
- The length fits the change: the description is always faster to read than the diff.
- It does not restate the title, and has no filler, private link or credential.
- You read the file that section 2 asks for, and did its own checks.
- If `this-repo.md` applies, you read it, and did its own checks.

Show the user the full text, exactly as it would be sent, with the attribution line of the session if it has one. If the text is saved to a file, give the path instead.
