# Guide: a comment, or a tool?

For agents, in any codebase. How to decide if a comment is needed, useless or missing, and when a tool does the work better.

**Read all of it before you decide anything about a comment.** It is short enough for that, and a part read alone gives wrong decisions: for example, "useless, delete it" without the two conditions of step 4.

Use it to:

- **write a comment, or decide if a new rule needs one:** start at "The decision, in five steps";
- **sort the comments that exist:** start at "Task: sort the comments that exist".

**Requirements:** the repository must contain a folder `comment-lint`, with the script `list-until-tool.mjs`, which lists the comments marked `@until-tool`: those that stay only until a tool replaces them. If one is missing, tell the user.

**The rules are in `.claude/rules/comments.md`, with the files beside it that start with `comments-`.** Read them first. They say what you may write, change and delete. This guide gives the reasoning. If the two disagree, the rules win: tell the user, and propose the correction of this guide.

## Why it matters

**For an agent, the code is the real documentation.** It reads each line to understand what the program does, and acts on it. **It reads a comment in the same way,** so a comment must earn its place like a line of code. **No comment is better than a comment that repeats the code.**

**A useless comment is like dead code,** such as a function that nobody calls: the agent must read it, and understand that it is worth nothing. But no compiler or linter reports it. So both mistakes are bugs:

| Bug | What happens |
| --- | --- |
| **A useless comment is there** | It fills the context, hides the crucial ones, and becomes false when the code changes |
| **A crucial comment is missing** | The agent "repairs" code that was right, and nothing warns it |

The second is worse: the first wastes attention, the second breaks code. A **false** comment does both.

An agent has no memory of the project: it did not see the discussion, the incident or the first attempt that failed. It reads a small part of the code, and it likes to simplify, clean up and repair. When something seems strange, it investigates. **When nothing seems strange, it acts.** A crucial comment is the signal that makes it stop.

## The decision, in five steps

### Step 1: find the kind

A comment has one of four kinds, and the kind says who can judge it:

| Kind | For | It is useless when | Who decides |
| --- | --- | --- | --- |
| **Product** | Users | A user learns nothing from it | The rules for the public API |
| **Human** | People | The human no longer needs it | The human, never the agent alone |
| **Agent** | The next agent | The three questions below say so | You, with this guide |
| **Marker** | A program | No program reads it any more | Whoever changes that program |

**The rest of this guide is about agent comments only.** If a comment has no clear kind, or may help a human, leave it and tell the user.

### Step 2: ask the three questions

Name the **wrong change** first: what would an agent do here, with confidence, if the comment was not there? If you cannot name one, no comment is needed. **A change that breaks nothing is not a wrong change:** a comment is useless when the agent would end with the same correct code without it.

First, two cases where you do not answer yet:

- **It warns, with no reason** ("Be careful"): go to "How to treat a vague warning".
- **It says something false:** go to the row "False" of "Task: sort the comments that exist".

| Question | If the answer is no |
| --- | --- |
| 1. Is the code right, but does it look wrong, useless or free to change? | Nobody has a reason to make the wrong change |
| 2. Is there no sign of the reason here: not in the code, a name, a type, or the code that is called? A sign must say the **reason**, not only show what the code does | The agent already sees it: the comment repeats |
| 3. Would the wrong change pass every check and test that runs on every pull request? See it fail before you answer no | A tool stops the agent, which then investigates |

- **Three yes: crucial.** Go to step 3.
- **One no: useless.** Do not write it. If it exists, delete it.
- **Not sure:** read the callers, the tests and the git history. Still not sure: keep it, and ask.

A comment that only tells the past, such as "moved from another file", is useless too: it changes nothing for the code of today.

What the comment protects does not change the answers. It says where to start: a wrong answer for a user, a stolen key or an action that cannot be undone comes before a slow build.

**The typical crucial comment is about faraway code.** The code is right because of something in another file, another package or a service, and the agent reads only this place:

| The reason is | The comment |
| --- | --- |
| Here, or in the code that is called | Useless |
| Far away, and a tool catches the wrong change | Useless: the failure leads to the reason |
| **Far away, and nothing catches the wrong change** | **Crucial: it is the only sign that the reason exists** |

**A faraway comment MUST be protected by a tool that detects when it must be evaluated again.** The faraway code can change without anybody looking at the comment, which then becomes false. **If the reason is in code that can be read here,** in this repository or in an installed dependency, the comment needs a link, which the lint watches. If the reason is in a service or in another repository, no tool can watch it: give its source and its version, or the date when somebody saw it. See "Faraway comments: a link that the lint watches".

### Step 3: try something stronger

A crucial comment is the last protection, so first look for a better one. Ask: **if someone makes the wrong change, what could show it?** Look for a check or a test that exists already, before you propose a new one.

| Answer | Do |
| --- | --- |
| The wrong change can become impossible | One source, a generated copy, or a stricter type. **Try this first** |
| The code can refuse to run | An error in the function that is called |
| Comparing two texts shows it | A check |
| Running the code shows it | A test |
| No test can see it, because the result is the same, but other code proves the reason | **A comment with a link** to the code that proves it. Typical cases: security, a rare failure, the order of steps, a cost that no test measures |
| Nothing in the code proves it: a decision, or a service whose code we cannot read | **A comment with the full reason**, and `@no-code decision` or `@no-code outside` in place of the link, if the lint has this rule |

Two exceptions, where a comment stays needed:

- **Two places differ on purpose:** say why, or an agent will "repair" one of them.
- **The other place is in another repository:** no check here can compare them. Name the repository and the version.

"Keep in sync", "must match" and "same as" are instructions, and a tool can often enforce them. "This is right, because..." is a reason, and often needs the comment.

Do not build a tool that nobody asked for: propose it, write the comment, and mark it with `@until-tool`.

### Step 4: check that the tool covers it all

**A tool replaces a comment only if both are true:**

1. It covers **everything** that the comment says.
2. It runs on **every pull request**. A check that is switched off, or that runs only at night or at the release, does not count.

If one is false, keep one short sentence for the rest.

- **Prove it:** make the wrong change in a private copy, and see the tool fail.
- **Order:** add the tool first, and delete the comment last. Until then, the comment is the only protection.
- **The failure does not have to give the reason.** The agent sees that something is wrong, investigates, and finds it. A reason in the message only saves time. **Never weaken the tool to make it pass.**

### Step 5: write it

**Say what must stay true, and what breaks.** Nothing else.

```ts
// ❌ Be careful here.
// ❌ Send the fields.
// ✅ Keep the order of the fields: the server reads them by position, so a swap gives wrong values without an error.
// ✅ `get` returns 0 for a key that was never written, like a real zero: only `has` tells them apart.
```

The word "Warning" adds nothing. The last line protects a call to `has` that looks useless: without it, the program gives a silent wrong answer.

- **Never invent a reason.** If you do not find it, ask the user.
- **Give the full reason in words** when it is far away. The sentence must be enough alone to prevent the mistake. Then add the link, if the lint of the repository watches it.
- **For something outside the repository,** add its source and version. If it has none, add the date when somebody saw it, from the commit or from that person.
- **Do not cite** the ID of a rule or a private document: they change, and the reader may not have them.
- **If the same reason applies in many places,** do not repeat the comment: put the reason in the error message of a check.

## Faraway comments: a link that the lint watches

**This is mandatory for each crucial comment whose reason is in other code.** Without a link, nobody can verify the comment, and nobody sees when it becomes false.

```ts
// Keep the order of the fields: the server reads them by position, so a swap gives wrong values.
// @see-code common/src/decode.ts#decodeFields 3f2a91c4
```

**The lint decides when to look. The agent investigates, and decides if the comment is still true.** The last word of the link is a fingerprint of the target. When the target changes, moves or disappears, the lint fails until somebody evaluates the comment again.

**[FARAWAY-COMMENTS.md](FARAWAY-COMMENTS.md) gives all the mechanics:** the tags and how to rename them, what a link can point to, how to evaluate a comment again, what no tool sees, and how to install the rule in a repository.

**If the repository does not have this rule,** write no link and no `@no-code`: the section "Faraway comments" of `comments.md` says what to do instead.

## Comments that wait for a tool: `@until-tool`

When an existing codebase moves to these rules, you meet many comments that a tool could replace. You cannot build every tool at once. **Until the tool exists, keep the comment, and mark it:** "this comment is here because the tool is not built yet".

```ts
// Each suite has its own port: two suites on the same port fail at random.
// @until-tool check: compare the ports of all the suites
```

The form is `@until-tool <kind>: <what the tool must catch>`, on its own line, just after the sentence:

| Kind | The tool that is missing |
| --- | --- |
| `design` | A type, or a design that makes the mistake impossible |
| `generate` | One source, and generated copies |
| `lint` | A lint rule |
| `check` | A command that reads the repository |
| `test` | A test that runs the product |

**When to write it:** only if the comment is crucial, and step 3 found a tool that could catch the mistake. A useless comment is deleted, not marked. If no tool can see the mistake, there is nothing to wait for.

- **The sentence stays complete.** The marker never replaces the reason: today, the comment is the only protection.
- **Say what the tool must catch,** not only "add a test". The person who builds it reads this line first.
- **If a tool covers a part already,** mark only the rest.
- **For a faraway comment,** the marker can stand beside `@see-code`: the link protects the comment until the tool replaces it.
- **In Solidity, use `//`:** a `///` comment refuses an unknown tag, and the file does not compile.
- **It is a marker.** Nobody deletes it alone: remove it with its comment, in the change that adds the tool, after step 4.

**List what is waiting:**

```sh
node <folder of comment-lint>/list-until-tool.mjs
```

Run it at the root of the repository. If the repository gives another name to this tag, add `--tag <name>`, once for each name. It prints each marker by kind, with its file and its line, and fails if one has the wrong form. It does not read Markdown files. The list is the work that is left: start with the comments that protect a user, a key, or an action that cannot be undone.

## How to treat a vague warning

"Warning!", "Be careful", "Important", "Do not touch", "Tricky": a warning with no reason, or with a reason that nobody can verify.

**It is not useless, it is unfinished.** Somebody wrote it for a reason, so it is often a crucial comment that was badly written. But as it is, it does not help: it does not say **what** must not change, **why**, or **what breaks**. If you just delete it, the last trace of a real trap disappears. Read it as: "there may be a trap here, and nobody wrote which one". **Investigate before you change the code or the comment:**

1. Read the code, its callers, its tests and the git history of the line.
2. Make the change that the warning seems to forbid, in a private copy. Run the tests and the checks.
3. Decide:

| The investigation shows | Do |
| --- | --- |
| A trap, and a tool catches all of it, on every pull request | Delete the warning |
| A trap, and a tool could catch it | Propose the tool. Until it exists, write the real reason, and mark it with `@until-tool` |
| A trap that no tool can see | Replace the warning with the real reason |
| Proof that the trap is gone: the code that caused it no longer exists | Delete the warning, and say why in your answer |
| Nothing certain | Keep it, and ask the user. **"I found nothing" is not a proof** |

## Task: sort the comments that exist

For each comment, follow the five steps, then:

| Result | Do |
| --- | --- |
| Useless | Delete it, and list it in your answer |
| Crucial, and a tool already covers only a part | Shorten it to the rest |
| Crucial, and a tool could catch the mistake | Keep it, mark it with `@until-tool`, and propose the tool |
| Crucial, but too long | Keep the reason or the outside fact, and shorten the rest |
| Crucial, and no tool can see the mistake | Keep it. Correct its words if step 5 asks for it. If it is about faraway code, give it a link |
| Vague | Investigate it, as above |
| **False** | Correct it from the code. Delete it if the corrected text would be useless. If the code then looks useless, ask before you change it: the comment may have been its only reason |
| Not an agent comment, or no clear kind | Leave it. If it seems wrong, tell the user |

## Task: find the missing comments

Nobody can search for a comment that is not there. Look for the **trap**: code that is right, and looks wrong, useless or too complicated.

Expect more missing tests than missing comments.

## Examples

All invented. Each one says which answers of step 2 decide.

### The same rule, with and without a comment

A web shop in English and French. The rule is "every message shown to a user exists in every language". Two methods can enforce it, and each one needs other comments.

**Choice 1: a type requires every language.**

```ts
// ❌ Useless: without `fr`, the code does not compile
// Do not forget the French text.
const pay: Message = { en: 'Pay', fr: 'Payer' };
```

Here, question 3 is **no**. But the type itself is another place, with another wrong change: someone in a hurry writes `fr?: string`.

| Question | Answer |
| --- | --- |
| 1. Right, but looks free to change? | Yes: an optional language seems practical |
| 2. No sign of the reason here? | Yes: the type does not say what a user sees |
| 3. Passes every check and test? | Yes: everything compiles, and the button is empty |

```ts
// ✅ Crucial
/** Every language stays required: with an optional one, a missing text compiles and the user sees an empty button. */
type Message = { en: string; fr: string };
```

**Choice 2: a check compares the names of the messages in the two files, on every pull request.** No comment is needed in these files: question 3 is **no**.

**The same rule needs a comment with one method, and none with the other.** Decide after you have chosen the method, and for each place.

### The code already refuses

```ts
// ❌ Useless: `openStore` throws when the name is unknown
// The name must exist in the configuration.
const store = openStore('orders');
```

Question 2 is **no**: the code that is called says it, at the moment when it matters. Know what it really checks: if `openStore` accepts two stores on the same port, that mistake needs its own tool.

### No test can see it

A release has two jobs: `build` installs the dependencies and makes the package, and `publish` downloads the package and holds the secret token. One job would be shorter. Three **yes**: it looks too complicated, nothing says why, and with one job the right package is still published. But the code of every dependency would run beside the token.

```yaml
# ❌ Vague
# Keep this job separate, for security.

# ✅ Crucial
# No third-party code runs beside the token: this job never installs the dependencies, because one that is
# malicious could steal it.
publish:
```

### A decision, and a service outside

```ts
// ✅ Crucial: no code proves a decision. Without it, an agent "repairs" the old files.
// Discontinued: the code stays as it is.
// @no-code decision
'old-app/**',
```

```yaml
# ✅ Crucial: the wait looks useless, and the proof is on a server that we cannot read.
# The registry accepts a package before it lists it (seen on 2026-03-02).
# @no-code outside
- name: Wait until the registry serves the version
```

## Before you answer

- [ ] I read the comment rules of the repository, and the whole of this guide.
- [ ] For each comment, I know the kind, and I named the wrong change.
- [ ] I answered the three questions from the code, the tests and CI, not from memory.
- [ ] Each tool that replaces a comment covers all of it, runs on every pull request, and I saw it fail.
- [ ] Each faraway comment has a link that the lint watches, or `@no-code`, or I reported it as "faraway, not protected".
- [ ] I invented no reason, and I deleted no vague warning without a proof.
- [ ] I did not touch a human comment or a marker.

Then report each decision in one line. If your task gives its own table, such as an inventory, use that one instead:

```markdown
| Place | Kind | Wrong change without it | Questions 1, 2, 3 | Decision |
| --- | --- | --- | --- | --- |
| <file and line> | <agent, product, human, marker> | <the change, or "none"> | <yes, yes, no> | <write, keep, shorten, delete, propose a tool, ask> |
```
