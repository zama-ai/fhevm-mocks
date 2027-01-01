# Faraway comments: how they are checked

For agents and people, in any repository that has the lint rule `valid-code-link`. Read it before you write, change or evaluate a comment with a link.

A **faraway comment** gives a reason that is in other code. That code can change without anybody looking at the comment, which then becomes false. So the comment holds a link to that code, and the lint fails when the comment must be evaluated again.

**The lint says when to look. You decide if the comment is still true.**

## The tags

This page uses the default names. A repository can choose others: they are in `settings.commentTags` of its ESLint configuration.

| Role in the settings | Default name  | It says                                           |
| -------------------- | ------------- | ------------------------------------------------- |
| `codeLink`           | `@see-code`   | This code proves the comment                      |
| `noCode`             | `@no-code`    | No code can prove the comment                     |
| `untilTool`          | `@until-tool` | The comment waits for a tool that must replace it |

```ts
// Keep the order of the fields: the server reads them by position, so a swap gives wrong values.
// @see-code common/src/decode.ts#decodeFields 3f2a91c4
```

The form is `@see-code <file>#<name> <fingerprint>`:

- **`<file>`** starts from the root of the repository.
- **`<name>`** is a declaration in that file, never a line number.
- **`<fingerprint>`** is what the target was when somebody last checked the comment. The lint gives it. Spaces, layout and comments do not count in it, except in YAML, shell and Makefiles, where the spaces inside a line count.

For an installed dependency, from npm or from Soldeer, write its version and no fingerprint: `@see-code ethers@6.17.0/src.ts/providers/abstract-provider.ts#defaultOptions`.

When no code can prove the reason, write `@no-code decision` for a choice, or `@no-code outside` for a service whose code cannot be read here.

### Where the tag goes

- On its own line, after the sentence that gives the **full** reason. A reader who is busy does not open the link.
- In a plain comment: `//` in TypeScript, JavaScript and Solidity, `#` in YAML, shell and Makefiles.
- **Never in a product comment,** the documentation that users read: they cannot open the link. The lint refuses a link in `/** */` and in `///`, whatever the name of the tag.

**In published code, a link is allowed,** in an agent comment only:

```ts
/**
 * Encodes the fields of a request.
 *
 * @returns The bytes to send.
 */
export function encodeFields(request: Request): Uint8Array {
  // Keep the order of the fields: the server reads them by position, so a swap gives wrong values.
  // @see-code common/src/decode.ts#decodeFields 3f2a91c4
  return concat([request.id, request.amount]);
}
```

The lint cannot tell a product comment that is written with `//`, such as a text above a public element: do not put a link there.

### What a link can point to

| File                   | Name                                                                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript, JavaScript | `f`, `Class.method`, `Type.field`, `CONSTANT.key`, or a test by its title: `"refuses a stranger"`. A test that is skipped is not found |
| Solidity               | `f`, `Contract`, `Contract.f`, `Contract.Error`, `Contract.constructor`. With overloads: `Contract.f(uint256,bytes)`                   |
| Makefile               | A target or a variable                                                                                                                 |
| YAML                   | The keys that lead to it: `jobs.publish`. What is inside a list has no name: link to the key that holds the list                       |
| Shell                  | A function or a variable                                                                                                               |

**The best target is a test or a check** that fails if the reason is no longer true. Then a type, a constant or a function. Choose the smallest one that proves the comment: a whole contract changes often, and asks for an evaluation each time.

## Write a link

1. Find the code that proves the comment, and read it.
2. Write the link without a fingerprint, and run the lint. It gives the fingerprint.
3. Add it. By doing so, you say: "I read this code, and it proves the comment".

If you are not sure that it does, do not write the link. Say it in your answer.

## When the lint fails

| It says                                 | Do                                                                                                                                                          |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The target **changed**                  | Evaluate the comment again, as below                                                                                                                        |
| The file or the name **does not exist** | Find where the code went, with a search and the git history. Evaluate the comment, then write the new link. If the code is gone, the reason may be gone too |
| The dependency has **another version**  | Read the same code in the new version, and evaluate the comment                                                                                             |
| The name is **ambiguous**               | Choose one of the names that it lists                                                                                                                       |

**Never write a new fingerprint only to make the lint pass.** It is a statement that you checked the comment, and nobody will look at it again until the next change.

### Evaluate a comment again

Read the comment, the code around it, the target, and what changed in it (`git log -p -- <file>`). Answer one question: **does the target still prove the comment?**

| Answer       | Do                                                                                                                    |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| **Yes**      | Write the new fingerprint. Say in your answer which lines prove it                                                    |
| **No**       | Correct the comment, or delete it if its reason is gone. Look at the code that it protects: it may have to change too |
| **Not sure** | Change nothing, say what you could not verify, and ask                                                                |

Report each evaluation in one line:

```markdown
| Comment         | Target        | Still true?         | Proof                     |
| --------------- | ------------- | ------------------- | ------------------------- |
| <file and line> | <file>#<name> | <yes, no, not sure> | <the lines that prove it> |
```

## What no tool sees

- **A fingerprint written without an evaluation.** The review asks for the proof.
- **A change in something that the target uses,** such as a function that it calls. Before a release, evaluate all the links.
- **A change in the code around the comment.** The person who edits it has the comment in view, and must read it.
- **A crucial comment with no link.** The lint does not ask for one.

To list all the links: `git grep -nE '@see-code|@no-code'`, with the names of your repository.

## Install it in a repository

Copy the two folders, the ESLint plugin and `solidity-rules/`, which reads the names in the Solidity files. Then, in the ESLint configuration:

```js
export default [
  // The names of the tags, for every language. Omit one to keep its default name.
  { settings: { commentTags: { codeLink: '@see-code', noCode: '@no-code', untilTool: '@until-tool' } } },
  {
    files: ['**/*.sol'],
    plugins: { x: plugin },
    language: 'x/solidity-comments', // 'x/hash-comments' for YAML, shell and Makefiles
    // Only if Solidity needs another name.
    settings: { commentTags: { codeLink: '@proof' } },
    rules: {
      'x/valid-until-tool': 'error',
      'x/unknown-comment-tag': 'error',
      'x/valid-code-link': ['error', { root: ROOT, solc: '0.8.24', pathAliases: { '<current>': 'v2' } }],
    },
  },
];
```

- **`root`**: the folder that the paths start from. **`solc`**: the version that reads the Solidity targets. **`pathAliases`**: short names for parts of a path that change at each release.
- **To rename a tag later,** replace the old name in every comment, in the same change. The lint ignores a name that is no longer in the settings, so an old link would protect nothing, in silence.
- **A wrong name of tag or role stops the lint,** so a spelling mistake in the settings is not ignored.
- **Run it on the whole repository, on every pull request.** On the changed files only, it misses the main case: the target changed, and the file of the comment did not.
- **Do not use the cache of ESLint** (`--cache`): it skips a file that did not change, even if its target did.
