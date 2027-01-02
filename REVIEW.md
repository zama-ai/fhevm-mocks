# REVIEW.md

What to check when you review a pull request, in addition to bugs.

## Public API

The public API is everything that a user can import or call from a published package (the `pkg/` folders listed in [AGENTS.md](AGENTS.md)): names, types, signatures, default values and documented errors. Users depend on it, and a published version cannot be taken back. A fix that makes a function do what its documentation says is not an API change.

1. **Does this pull request change the public API?** Look for anything added, removed, renamed or retyped, a changed default value, and a new or changed documented error. A change outside `pkg/` counts too when it is copied or generated into it.
2. **If it does, is the pull request only about that feature,** with its tests and docs? A bug fix or a refactoring that changes the API on the way is a blocking problem, even when the change is small or useful. Ask to move it to its own pull request.
3. **Does the description say that a maintainer approved the API** before the work started? If not, ask for it. Do not assume it.

In your review, name each public element that changes, and say what a user must do. If nothing changes, say so in one sentence.

## Comments

**Evaluate every comment of the code that changed.** The author must do it before each commit: verify the result. A wrong decision about a comment is a bug, and must not be merged:

- **An unnecessary agent comment must be deleted.** List it in the report.
- **A missing crucial comment must be added.** Report it to the user, and have it evaluated by another agent than the one that wrote it: is the reason true, and are the three answers of `comments.md` "yes"?

Never delete a human comment or a marker: report it.

### Missing comments

A missing crucial comment is a bug: the code is right, but the next agent will undo it. [comments.md](.claude/rules/comments.md) says what a crucial comment is.

1. **Read the changed code as if you knew nothing of the task.** Is there a place that looks wrong, useless or free to change, with no sign of the reason? Ask the three questions of `comments.md`.
2. **If the three answers are yes, report it as a bug.** Name the wrong change that the comment would prevent. If you cannot name one, do not report it.
3. **Do not write the reason yourself if you do not know it.** Ask the author.

A comment that the change made false is a bug too: correct it, or delete it if the corrected text would be unnecessary.

**A new fingerprint in a link (the last word after `@see-code`) says that somebody checked the comment again.** No tool can verify it. Read the target and the comment: if the target no longer proves the comment, report it as a bug. [FARAWAY-COMMENTS.md](guardrails/FARAWAY-COMMENTS.md) says how.
