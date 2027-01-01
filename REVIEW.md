# REVIEW.md

What to check when you review a pull request, in addition to bugs.

## Public API

The public API is everything that a user can import or call from a published package (the `pkg/` folders listed in [AGENTS.md](AGENTS.md)): names, types, signatures, default values and documented errors. Users depend on it, and a published version cannot be taken back. A fix that makes a function do what its documentation says is not an API change.

1. **Does this pull request change the public API?** Look for anything added, removed, renamed or retyped, a changed default value, and a new or changed documented error. A change outside `pkg/` counts too when it is copied or generated into it.
2. **If it does, is the pull request only about that feature,** with its tests and docs? A bug fix or a refactoring that changes the API on the way is a blocking problem, even when the change is small or useful. Ask to move it to its own pull request.
3. **Does the description say that a maintainer approved the API** before the work started? If not, ask for it. Do not assume it.

In your review, name each public element that changes, and say what a user must do. If nothing changes, say so in one sentence.
