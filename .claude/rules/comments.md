---
paths:
  - '**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,sol,yml,yaml,sh,bash,zsh,mk,toml,py}'
  - '**/{Makefile,makefile,GNUmakefile,Dockerfile}'
---

# Comments

These rules apply to any repository. Another file of `.claude/rules/` can add what is specific to this one, such as its markers. If the two disagree, the specific file wins.

**Requirements:** none. If the repository has them, three things complete these rules, in the folder `guardrails/` by default: the guide `COMMENT-OR-TOOL.md`, the page `FARAWAY-COMMENTS.md`, and the lint `comment-lint`.

## Before you write, change or delete a comment

1. **Find its kind.** The kind says who it is for, and what you may do:

   | Kind        | For                                                | You may                                                                |
   | ----------- | -------------------------------------------------- | ---------------------------------------------------------------------- |
   | **Product** | The users of a published package                   | Write it and correct it                                                |
   | **Human**   | The people who work on the code. It has `@remarks` | Write it only when a human asks. Never change or delete it on your own |
   | **Agent**   | The next agent                                     | Write it, correct it and delete it, by the three questions below       |
   | **Marker**  | A program, or the limits of a block                | Change it only if your task is to change what reads it                 |

2. **No clear kind, or it may help a human?** Leave it, and tell the user.
3. **Apply the section of that kind.**

## All kinds, except markers

- Never invent a reason or a fact. If you do not know it, ask.
- Name no other file of the repository: describe its role, because a name goes stale when the file moves. Two exceptions: a link that a tool watches (see "Faraway comments"), and the header of a copied or generated file, which names its source by its file name or its command, never by a path.
- When your change makes a comment wrong, correct it or delete it in the same change. For a human comment, say it and propose the new text.
- Do not cite the ID of a rule or a private document: they change, and the reader may not have them.
- Do not keep code in comments: delete it, git keeps it. If it must come back, say why in one sentence. If you did not write it and do not know, ask. An example in the documentation is not concerned.

## Agent comments

They give the next agent what it cannot find in the code, so that it does not break what is right. In internal code, and inside the functions of published code, they are the only comments that you write on your own.

**An agent comment says one of two things:**

- **Why** the code is like this, above all when it looks wrong, useless or incomplete.
- **How something outside the repository behaves**, such as a service, a chain or a tool, with its source and version. If it has none, give the date when somebody saw it. Take the date from the commit, or ask: today's date is right only if you saw it today.

### Is it needed?

**A comment that warns without a reason, or that is false, is not judged by the questions:** go to its row in the table below.

First name the **wrong change**: what would an agent do here, with confidence, without the comment? If you find none, no comment is needed. A change that breaks nothing is not a wrong change. Then write or keep the comment only if the three answers are **yes**:

1. Is the code right, but does it look wrong, useless or free to change?
2. Is there no sign of the reason here: not in the code, a name, a type, or the code that is called? A sign must say the **reason**, not only show what the code does.
3. Would the wrong change pass every check and test that runs on every pull request?

Answer from the code, the tests and the CI, not from memory. Before you delete a comment because of question 3, make the wrong change in a private copy, and see the check fail.

| Result                                                  | Name        | Do                                                                                                                                                                                               |
| ------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Three **yes**                                           | **Crucial** | Write it. If it exists, keep the reason or the outside fact, and shorten the rest. If it is missing, that is a bug                                                                               |
| One **no**, or it only tells the past                   | **Useless** | Do not write it. If it exists, delete it                                                                                                                                                         |
| It warns without a reason: "Be careful", "Do not touch" | **Vague**   | There may be a real trap. Investigate before you change the code or the comment, then write the real reason. Delete it only with a proof that the trap is gone: "I found nothing" is not a proof |
| It is false                                             |             | Correct it from the code. Delete it if the corrected text would be useless. If the code then looks useless, ask before you change it                                                             |
| You cannot tell                                         |             | Investigate. If you still cannot tell, keep it and ask                                                                                                                                           |

To investigate, read the callers, the tests and the git history.

**Read `COMMENT-OR-TOOL.md` in full, if the repository has it,** before you sort existing comments, when you meet a vague warning, or when the three questions do not settle the case. It gives the reasoning, the choice between a comment and a tool, and examples.

### Faraway comments

The typical crucial comment is about **faraway code**: this code is right because of something in another file, another package or a service. The agent reads only this place, so the comment is the only sign that the reason exists.

**Such a comment must be protected by a tool that detects when it must be evaluated again,** because the faraway code can change without anybody looking at the comment, which then becomes false. This concerns code that can be read here, in this repository or in an installed dependency. For a service or another repository, give the source and the version, or the date.

- **If the lint of the repository has the rule `valid-code-link`,** add the link after the sentence. The page `FARAWAY-COMMENTS.md` gives its form, what it can point to, and what to do when the lint fails. **Read it before you write or change a link.**

  ```ts
  // Keep the order of the fields: the server reads them by position, so a swap gives wrong values.
  // @see-code common/src/decode.ts#decodeFields 3f2a91c4
  ```

  **First look for the names of the tags in the specific file of this repository:** it can give other names than `@see-code`, `@no-code` and `@until-tool`. This page uses the default ones.

  The same line works in Solidity. In YAML, shell and Makefiles, it starts with `#`. If no code can prove the reason, write `@no-code decision` or `@no-code outside` in place of the link. So each crucial comment whose reason is not here ends with one of the two, and a comment with none was not checked.

- **Never put a link in a product comment.** A link is for the next agent, so it goes in an agent comment, in a plain `//` or `#` comment. This is allowed in published code too, such as inside the body of a public function.
- **Never write a new fingerprint, the last word of the link, only to make the lint pass.** It says that you read the target again, and that it still proves the comment. If it does not, look at the code that the comment protects too: it may now be wrong.
- **If it does not have this rule,** write no `@see-code` and no `@no-code`, and give the full reason in words. Say in your answer that the comment is "faraway, not protected", and propose the rule.
- Never delete a crucial comment because it has no link.
- Before you trust one that is not protected, find the faraway code, and check that the reason is still true.

### Is there something stronger?

Try, in this order: a clearer name or type, one source instead of two copies, a check or a test. If a comment says "keep in sync" or "must match", propose one of these.

**Until that tool exists, keep the comment, and mark it** on the line after the sentence:

```ts
// Each suite has its own port: two suites on the same port fail at random.
// @until-tool check: compare the ports of all the suites
```

The form is `@until-tool <kind>: <what the tool must catch>`. The kind is `design`, `generate`, `lint`, `check` or `test`. The sentence stays complete: the marker never replaces the reason. Remove both in the change that adds the tool.

Mark each crucial comment that a tool could replace. If it also has a link, write the link first, then the marker. Build the tool, even a small test, only if your task asks for it: else, propose it in your answer.

**A tool replaces a comment only if** it covers everything that the comment says, and runs on every pull request. If it covers only a part, shorten the comment to the rest. Add the tool first, and delete the comment last.

### How to write it

Say what must stay true, and what breaks:

```ts
// ❌ Repeats the code: Send the fields.
// ❌ Vague: Be careful here.
// ✅ Keep the order of the fields: the server reads them by position, so a swap gives wrong values without an error.
```

- Put it just above the code that the wrong change would touch.
- Keep it short, but give the full reason: the reader sees only this place.
- If the reason is in another file, explain it in words.
- If two places differ on purpose, say why, or an agent will "repair" one of them.
- If the same reason applies in many places, put it in the error message of a check, not in a comment at each place.

## Product comments

They document what a user can import from a published package, or call in a deployed contract. The user reads them in an editor, in the docs or in a block explorer, without the code. JSDoc or NatSpec on any other code is an agent comment, unless it has `@remarks`.

- Say what the function does, its parameters, its result, its errors and its limits.
- Use JSDoc with `@param`, `@returns` and `@throws`, without the types, or NatSpec in Solidity.
- Write nothing internal: no reason for the implementation, no name of an internal file or function, and no link such as `@see-code`. Put that in the body of the function, as an agent comment.

## Human comments

- Write one only when a human asks: "I want a human comment here". Then always write it. If it seems unnecessary, say so in one sentence.
- Use plain prose: simple, with no repetition. With the same meaning, the shorter, the better.
- On a function or a type, use JSDoc. Inside a function, use a block comment that explains the algorithm.
- Mark it with `@remarks`, or `@custom:remarks` in Solidity, where `@remarks` does not compile on a function.

## Markers

They look like comments and work like code: changing one can break a build, a check or a generated page. Never delete, move or reword one on your own. The only exceptions are `@see-code`, `@no-code` and `@until-tool`: the sections above say when you write, change or remove them.

Common markers:

- **Generated code:** `AUTO-GENERATED`, `DO NOT EDIT`, `@generated`.
- **Linters, formatters and checks:** `eslint-disable`, `eslint-enable`, `prettier-ignore`, `shellcheck disable`, `solhint-disable`, `forge-lint`, `markdown-link-check-disable-next-line`.
- **Compilers and types:** `@ts-expect-error` and the other `@ts-` comments, `@type {...}` in JavaScript, `#__PURE__`, `SPDX-License-Identifier`, `#!` on the first line.
- **Documentation tools:** `@inheritdoc`, `@internal`.
- **Comments that wait for a tool:** `@until-tool`.
- **Links of faraway comments:** `@see-code`, `@no-code`.
- **Blocks:** the start or the end of a block (`BEGIN`, `END`), or a line that separates two sections.

If you are not sure that a comment is a marker, ask, then add it if it is missing: to the specific file of the repository, or to this list if it is common to any repository. When you add, change or remove a kind of marker, update its list in the same commit.

## When you change a function or a type

Look at its old comments too, and apply these rules to each one. Leave the comments of the code that you do not change. In your answer, list the comments that you deleted.

## Comments that are older than these rules

A repository can hold many comments that do not follow these rules, and have no link and no marker. **They are not wrong for that reason:** one of them can be the only trace of a real trap.

- **Do not repair them all at once,** and do not turn the work on another task into a cleaning of comments. Apply the rules to new comments, and to those of the code that you change.
- **Before you rely on an old comment,** check that it is still true: nothing watched it.
- **Its kind is often not clear,** because nobody marked it. If it only repeats the code beside it, it is an agent comment. If it explains something that may help a human, leave it and tell the user.
- **Never add a link or a fingerprint to an old comment without evaluating it.** It would give a proof that nobody made.
- **To move a whole folder or a whole repository to these rules is a task of its own:** start it only when the user asks. First make the inventory, without changing anything, and show it to the user. Then repair in small changes that touch comments only: the false ones first, the useless ones last.
