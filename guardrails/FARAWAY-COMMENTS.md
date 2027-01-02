# Faraway comments: how they are checked

For agents and people, in any repository that has the lint rule `valid-code-link`. Read it before you write, change or evaluate a comment with a link.

**Requirements:** the repository must contain a folder `comment-lint`, with the ESLint rules that check the links. For links to Solidity code, it also needs a folder `solidity-lint` beside it. If one is missing, tell the user.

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

For an installed dependency, from npm or from Soldeer, write its version and no fingerprint: `@see-code ethers@6.17.0/src.ts/providers/abstract-provider.ts#defaultOptions`. This is not for a package of this repository, even if `node_modules` has a link to it: its version stays when its code changes. Link to its file, with a fingerprint.

When no code can prove the reason, write `@no-code decision` for a choice, or `@no-code outside` for a service whose code cannot be read here. So each crucial comment whose reason is not beside it ends with a link or with `@no-code`.

### Where the tag goes

- On its own line, after the sentence that gives the **full** reason. A reader who is busy does not open the link.
- In a plain comment: `//` in TypeScript, JavaScript and Solidity, `#` in YAML, shell, Makefiles and the other files where a comment starts with `#`.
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

| File                   | Name                                                                                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript, JavaScript | `f`, `Class.method`, `Type.field`, `CONSTANT.key`, or a test by its title: `"refuses a stranger"`. A test that is skipped, or inside a suite that is skipped, is not found |
| Solidity               | `f`, `Contract`, `Contract.f`, `Contract.Error`, `Contract.constructor`. With overloads: `Contract.f(uint256,bytes)`                                                       |
| Makefile               | A target or a variable                                                                                                                                                     |
| YAML                   | The keys that lead to it: `jobs.publish`. What is inside a list has no name: link to the key that holds the list                                                           |
| Shell                  | A function or a variable                                                                                                                                                   |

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
| The target is **not readable**          | Its end was not found, or the file does not parse. Link to another declaration that proves the comment                                                      |
| The name is **ambiguous**               | In Solidity, choose one of the names that it lists. Elsewhere, link to what holds the two, or give one of them another name                                 |

**Never write a new fingerprint only to make the lint pass.** It is a statement that you checked the comment, and nobody will look at it again until the next change.

### Evaluate a comment again

Read the comment, the code around it, the target, and what changed in it (`git log -p -- <file>`). Answer one question: **does the target still prove the comment?**

| Answer       | Do                                                                                                                                                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Yes**      | Write the new fingerprint. Say in your answer which lines prove it                                                                                                                                                   |
| **No**       | Look at the code that the comment protects. If the target makes it wrong, correct it, or ask if the intent is not clear. Then correct the comment, or delete it if its reason is gone, and write the new fingerprint |
| **Not sure** | Change nothing, say what you could not verify, and ask                                                                                                                                                               |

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
- **A test that skips itself when it runs,** with `this.skip()` or a condition. The link finds it, but it may prove nothing. Do not choose such a target.
- **A crucial comment with no link.** The lint does not ask for one.

To list all the links: `git grep -nE '@see-code|@no-code'`, with the names of your repository.

## Configure it in a repository

The rules are in the folder `comment-lint`. To read the names in Solidity files, it also needs the folder `solidity-lint` beside it. Both are copies: do not edit them in the repository. The configuration is yours.

It needs Node 22.18 or later, and the packages `eslint` (tested with 10.13), `typescript` and `typescript-eslint`. For a link to a Solidity file, it also needs `forge`, which downloads the version of solc.

In `eslint.config.mjs`, or in its own file, such as `comment-lint.config.mjs`, if the repository already has a configuration that is different for each package. First check that no script of the repository refuses a new configuration at this place. Then run `npx eslint --no-inline-config -c <file> .`. **Keep this option:** without it, ESLint fails on an `eslint-disable` comment that names a rule of your other configuration, and such a comment can silence our rules.

```js
import tseslint from 'typescript-eslint';
// Adapt this path, and the one of `ignores` below, to the place of the folder `comment-lint`.
import commentLint, { files } from './guardrails/comment-lint/index.mjs';

const plugins = { comments: commentLint };
const rules = {
  'comments/valid-until-tool': 'error',
  'comments/unknown-comment-tag': 'error',
  'comments/valid-code-link': ['error', { root: import.meta.dirname, solc: '0.8.24', pathAliases: {} }],
};

export default [
  // The folders that a tool writes, and the dependencies of each Foundry project. Write their full path: `**/lib/**` or
  // `**/cache/**` can also hide your own code.
  { ignores: ['contracts/out/**', 'contracts/cache/**', 'contracts/lib/**'] },
  // The copied tools have their own tests.
  { ignores: ['guardrails/**'] },
  // Only for a file of its own: the `eslint-disable` comments answer to your other configuration.
  { linterOptions: { reportUnusedDisableDirectives: 'off' } },
  // The names of the tags, for every language. Omit one to keep its default name.
  { settings: { commentTags: { codeLink: '@see-code', noCode: '@no-code', untilTool: '@until-tool' } } },
  { files: files.typescript, languageOptions: { parser: tseslint.parser }, plugins, rules },
  {
    files: files.javascript,
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins,
    rules,
  },
  {
    files: files.solidity,
    plugins,
    language: 'comments/solidity-comments',
    rules,
  },
  { files: files.hash, plugins, language: 'comments/hash-comments', rules },
];
```

- **`files`** is the list of the files whose comments can be read, in `files.mjs`, in the folder `comment-lint`. **Check that it covers yours:** `git grep -lE '@see-code|@no-code|@until-tool'` must name no other file, except the pages that explain the tags. ESLint skips a folder whose name starts with a dot only if your configuration ignores it.
- **For another name in one language,** add `settings: { commentTags: { codeLink: '@proof' } }` to its block.
- **`root`**: the folder that the paths start from. **`solc`**: the version that reads the Solidity targets. **`pathAliases`**: short names for parts of a path that change at each release.
- **To rename a tag,** write its new name in the `comments-<name>.md` of the repository, because `comments.md` shows the default one. If comments already use the old name, replace it in the same change. The lint reports a default name that is no longer in the settings, if it has the form of our tags. It also reports a link with a fingerprint whose tag has another name, such as the one of another language.
- **A wrong name of tag or role stops the lint,** so a spelling mistake in the settings is not ignored.
- **Run it on the whole repository, on every pull request.** On the changed files only, it misses the main case: the target changed, and the file of the comment did not.
- **Do not use the cache of ESLint** (`--cache`): it skips a file that did not change, even if its target did.
