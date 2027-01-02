# TypeScript rules for ESLint

One ESLint plugin, for what ESLint and `typescript-eslint` do not check. It names no project: **every value is in the ESLint configuration of the repository.** This folder is a copy, so do not edit it there.

**Requirements:**

- Node 22.18 or later.
- The packages `eslint` (tested with 10.13), `typescript` and `typescript-eslint`.
- For its tests, the package `prettier` and git.
- For `lint-style.mjs --changed`, a repository that uses git.

If one is missing, tell the user.

## Configure it

In the `eslint.config.*` of the repository. Turn on each rule that you want, as with any plugin. Adapt the two paths that name `guardrails` to the place of this folder:

```js
import tseslint from 'typescript-eslint';
import typescriptLint from './guardrails/typescript-lint/index.mjs';

export default [
  { ignores: ['dist/**', 'guardrails/**'] },
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tseslint.parser },
    plugins: { house: typescriptLint },
    settings: {
      forbiddenText: {
        oldName: {
          pattern: '\\bOldShop\\b',
          in: ['comments'],
          message: "'{{name}}' is the old name: write `NewShop`.",
          refuses: ['The cart of OldShop.'],
          accepts: ['The cart of NewShop.'],
        },
      },
    },
    rules: {
      'house/forbidden-text': 'error',
      'house/object-argument': ['error', { max: 3 }],
      'house/no-null-type': 'error',
    },
  },
  {
    // Published code: one more text, and the first one stays.
    files: ['src/**/*.ts'],
    settings: {
      forbiddenText: {
        ticket: {
          pattern: '\\bTICKET-\\d+\\b',
          in: ['comments', 'strings'],
          message: '{{name}}: our users cannot open it. Give the reason instead.',
          refuses: ['See TICKET-12.'],
          accepts: ['See the license.'],
        },
      },
    },
    rules: {
      'house/no-private-import': ['error', { pattern: '-dev$' }],
      'house/no-undeclared-import': 'error',
    },
  },
];
```

- **You choose the prefix,** here `house`. An `eslint-disable` line uses it, so changing it later changes these lines too. First search for the prefix that the repository already uses: `git grep -hoE 'eslint-disable[a-z-]* [a-z@/-]+'`.
- **If two blocks give options to one rule, the last one replaces the first.** If two blocks give `settings`, ESLint merges them by name. This is why the forbidden texts are in `settings`. Two texts with the same name are one text: the fields of the second block replace those of the first.

- **If each package has its own configuration,** put the rules for published code in the part that they share, and the style rules in one file at the root, such as `typescript-lint.config.mjs`. First check that no script of the repository refuses a new configuration at this place. Then run `npx eslint -c <file> .`. In this file, register each plugin that an `eslint-disable` line names, such as `@typescript-eslint`: else ESLint reports that the rule was not found. Also add `{ linterOptions: { reportUnusedDisableDirectives: 'off' } }`: these lines answer to your other configurations, and `--fix` would delete them.

### Choose the rules

1. **Read what the repository already says about its style:** its style guide, its skills and its rule books. For each sentence, look for a rule in the tables below, or in this one:

   | The repository asks for              | The rule, already in ESLint or `typescript-eslint`                                            |
   | ------------------------------------ | --------------------------------------------------------------------------------------------- |
   | Short functions                      | `max-lines-per-function`                                                                      |
   | A maximum width for comments         | `max-len`, with `comments`, and a very large `code` if a formatter sets the width of the code |
   | `import type` for types              | `@typescript-eslint/consistent-type-imports`                                                  |
   | `public` or `private` on each method | `@typescript-eslint/explicit-member-accessibility`                                            |

   If links such as `@see-code` are used, add `ignorePattern` to `max-len`: a link cannot be cut.

2. **For the other rules of this folder, ask the person who decides.** Give the list, with the number of problems that each one reports today. Do not leave one out in silence.
3. **For a problem in code that you may not change,** such as a published type, turn the rule off for that file only, with the reason. Never change a public API to please a style rule.
4. **Say which sentences of the style guide no rule checks:** they stay for the review.

## The rules

### For published code

| Rule                   | It refuses                                                                                                 | Option                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `no-private-import`    | The import of a private package, which a user cannot install                                               | `pattern`, mandatory: the names of the private packages |
| `no-undeclared-import` | The import of a package that the nearest `package.json` does not declare, or declares only for development | none                                                    |

### For any text

| Rule             | It refuses                                                                       | Values                          |
| ---------------- | -------------------------------------------------------------------------------- | ------------------------------- |
| `forbidden-text` | A text in the comments or the strings: an old name, a ticket, a private document | `settings.forbiddenText`, below |

It reads the comments, the strings and the templates. It does not read the text between JSX tags, or a regular expression.

Each text has its own name, and these fields:

| Field                | Mandatory | What it is                                                                                                                                                                    |
| -------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pattern`            | yes       | The source of a regular expression                                                                                                                                            |
| `in`                 | yes       | `'comments'`, `'strings'`, or both                                                                                                                                            |
| `message`            | yes       | What to write instead. `{{name}}` is the text that was found                                                                                                                  |
| `refuses`, `accepts` | yes       | Examples. **If the pattern gets one wrong, the lint stops.** A wrong pattern would refuse nothing, in silence. Each one is read as in the code: after `//`, or between quotes |
| `ignoreCase`         | no        | `true`: capitals do not count                                                                                                                                                 |
| `allow`              | no        | A list of patterns. A text inside one of their matches is allowed                                                                                                             |
| `allowInBackticks`   | no        | `true`: in a comment, a text between backticks is allowed                                                                                                                     |
| `skipGeneratedFiles` | no        | `true`: skip a file whose first comment says `AUTO-GENERATED`, `DO NOT EDIT` or `@generated`                                                                                  |

### For the style

These are choices, not truths. Take those that fit the repository. Before you turn one on, count what it reports: it may be a lot in old code.

| Rule                      | It asks for                                                                                                              | Fixes itself                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| `import-block`            | No blank line between two imports                                                                                        | yes                          |
| `type-imports-first`      | `import type` before the other imports                                                                                   | no                           |
| `separate-type-imports`   | Types in their own `import type` statement                                                                               | yes                          |
| `typed-parameters`        | An explicit type for each parameter, even in a callback                                                                  | no                           |
| `typed-variables`         | An explicit type when the value does not show it: `let a;`, `[]`, `{}`                                                   | no                           |
| `object-argument`         | One object when a function takes too many arguments. Option `max`, 3 by default. It reads the function declarations only | no                           |
| `no-null-type`            | `undefined`, not `null`, in a type                                                                                       | no                           |
| `readonly-parameters`     | `readonly` fields in the object that a function takes                                                                    | yes, then run the type check |
| `exported-function-types` | An exported type, when an exported function uses it                                                                      | no                           |
| `private-function-prefix` | `_` before the name of a function that the module does not export                                                        | no                           |
| `function-doc-jsdoc`      | `/** */` above a function or a type, not `//`. Option `markers`: the comments that a tool reads, which stay as they are  | partly                       |
| `function-doc-lines`      | `/**` and `*/` on their own lines, for a function                                                                        | yes                          |
| `field-per-line`          | One field per line, from two fields                                                                                      | yes, then run Prettier       |
| `separator-lines`         | A separator of at most 80 slashes, with a blank line around it                                                           | partly                       |

**`function-doc-jsdoc` leaves some comments as they are:** those of the common tools (`eslint-`, `@ts-`, `prettier-ignore`, `biome-ignore`, `istanbul`, `#region`), those that hold one of your `markers`, and those with a link of `comment-lint/`, because a link must stay in a `//` comment. It reads the names of these tags in `settings.commentTags`, `@see-code` and `@no-code` by default.

## Check only what changed

Useful in a repository with old code, or for an agent that just wrote some. `<folder of typescript-lint>` is the folder of this page:

```sh
node <folder of typescript-lint>/lint-style.mjs --changed          # the uncommitted lines
node <folder of typescript-lint>/lint-style.mjs --changed --fix    # fix what it can
node <folder of typescript-lint>/lint-style.mjs src --summary      # the number of problems per rule
```

The first lines of the script give the other options. It reads `eslint.config.*` at the root, or the file that `--config` names.

## Test it

On every pull request, run ESLint, then the tests of this folder:

```sh
node --test '<folder of typescript-lint>/test/*.test.mjs'
```

They prove that the rules work. They do not test your values: for these, the examples of each forbidden text do.
