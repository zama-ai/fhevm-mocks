---
paths:
  - '**/*.{ts,mjs,js,sol,sh,yml}'
  - '**/Makefile'
---

# Comments

These rules apply to any repository. Another file of `.claude/rules/` can add what is specific to this one, such as its markers. If the two disagree, the specific file wins.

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
- Name no other file of the repository: describe its role, because a name goes stale when the file moves. Two exceptions: a link that a script watches (see "Faraway comments"), and the header of a copied or generated file, which names its source by its file name or its command, never by a path.
- When your change makes a comment wrong, correct it or delete it in the same change. For a human comment, say it and propose the new text.
- Do not cite the ID of a rule or a private document: they change, and the reader may not have them.
- Do not keep code in comments: delete it, git keeps it. If it must come back, say why in one sentence. If you did not write it and do not know, ask. An example in the documentation is not concerned.

## Agent comments

They give the next agent what it cannot find in the code, so that it does not break what is right. They are the only comments that you write on your own, in internal code and inside the functions of published code.

**An agent comment says one of two things:**

- **Why** the code is like this, above all when it looks wrong, useless or incomplete.
- **How something outside the repository behaves**, such as a service, a chain or a tool, with its source and version. If it has none, give the date when it was seen.

### Is it needed?

First name the **wrong change**: what would an agent do here, with confidence, without the comment? If you find none, no comment is needed. A change that breaks nothing is not a wrong change. Then write or keep the comment only if the three answers are **yes**:

1. Is the code right, but does it look wrong, useless or free to change?
2. Is there no sign of the reason here: not in the code, a name, a type, or the code that is called?
3. Would the wrong change pass every check and test that runs on every pull request?

| Result                                                  | Name        | Do                                                                                                                                                                                               |
| ------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Three **yes**                                           | **Crucial** | Write it. If it exists, keep the reason or the outside fact, and shorten the rest. If it is missing, that is a bug                                                                               |
| One **no**, or it only tells the past                   | **Useless** | Do not write it. If it exists, delete it                                                                                                                                                         |
| It warns without a reason: "Be careful", "Do not touch" | **Vague**   | There may be a real trap. Investigate before you change the code or the comment, then write the real reason. Delete it only with a proof that the trap is gone: "I found nothing" is not a proof |
| It is false                                             |             | Correct it from the code, or delete it. If the code then looks useless, ask before you change it                                                                                                 |
| You cannot tell                                         |             | Investigate. If you still cannot tell, keep it and ask                                                                                                                                           |

To investigate, read the callers, the tests and the git history.

### Faraway comments

The typical crucial comment is about **faraway code**: this code is right because of something in another file, another package or a service. The agent reads only this place, so the comment is the only sign that the reason exists.

**Such a comment must be protected by scripts that detect when it must be evaluated again,** because the faraway code can change without anybody looking at the comment, which then becomes false. This concerns code that can be read here, in this repository or in an installed dependency. For a service or another repository, give the source and the version, or the date.

- **If the repository has these scripts,** add the link that they watch, after the sentence, in the format that they read.
- **If it has none,** write no `@see-code` and no `@no-code`, and give the full reason in words. Say in your answer that the comment is "faraway, not protected".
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

They document what a user can import from a published package. The user reads them in an editor or in the docs, without the code.

- Say what the function does, its parameters, its result, its errors and its limits.
- Use JSDoc with `@param`, `@returns` and `@throws`, without the types, or NatSpec in Solidity.
- Write nothing internal: no reason for the implementation, no name of an internal file or function. Put that in the body of the function, as an agent comment.

## Human comments

- Write one only when a human asks: "I want a human comment here". Then always write it. If it seems unnecessary, say so in one sentence.
- Use plain prose: simple, with no repetition. With the same meaning, the shorter, the better.
- On a function or a type, use JSDoc. Inside a function, use a block comment that explains the algorithm.
- Mark it with `@remarks`, or `@custom:remarks` in Solidity, where `@remarks` does not compile on a function.

## Markers

They look like comments and work like code: changing one can break a build, a check or a generated page. Never delete, move or reword one on your own.

Common markers:

- **Generated code:** `AUTO-GENERATED`, `DO NOT EDIT`, `@generated`.
- **Linters, formatters and checks:** `eslint-disable`, `eslint-enable`, `prettier-ignore`, `shellcheck disable`, `solhint-disable`, `forge-lint`, `markdown-link-check-disable-next-line`.
- **Compilers and types:** `@ts-expect-error` and the other `@ts-` comments, `@type {...}` in JavaScript, `#__PURE__`, `SPDX-License-Identifier`, `#!` on the first line.
- **Documentation tools:** `@inheritdoc`, `@internal`.
- **Comments that wait for a tool:** `@until-tool`.
- **Blocks:** the start or the end of a block (`BEGIN`, `END`), or a line that separates two sections.

If you are not sure that a comment is a marker, ask, then add it if it is missing: to the specific file of the repository, or to this list if it is common to any repository. When you add, change or remove a kind of marker, update its list in the same commit.

## When you change a function or a type

Look at its old comments too, and apply these rules to each one. Leave the comments of the code that you do not change. In your answer, list the comments that you deleted.
