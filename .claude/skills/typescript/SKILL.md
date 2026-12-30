---
name: typescript
description: House rules for TypeScript in this repository - undefined over null, object arguments, shared helpers for repeated checks, function length, blank lines between steps, type imports, allowed ESLint packages, doc comments, comment width, an import block without blank lines, explicit types for every parameter and variable, one field per line in types, interfaces, and object literals, and the name and form of a type that only describes the parameters of one function. Use when writing, changing, or reviewing any TypeScript file.
---

# TypeScript

Apply these rules to every TypeScript line you write or change. When you touch code that breaks a rule, fix the code you touch. Do not rewrite a whole file for a rule unless the user asks.

ESLint, `tsc`, and Prettier still apply. These rules come on top of them.

## 1. Use `undefined`, not `null`

An absent value is `undefined`. Use `null` only where an outside format requires it, such as JSON or a library's type.

The best form is an optional property that also accepts `undefined`:

```ts
type RunOptions = {
  confirmations?: number | undefined;
};
```

A function that may find nothing returns `T | undefined`, not `T | null`.

## 2. Pass one typed object when a function takes more than three arguments

A function with four or more arguments takes one object whose type names each field. A function with up to three arguments takes them directly. Rule 17 gives the preferred name of the type.

```ts
// Not this: which string is the account, and which the address?
function signerFor(role: Role, chainId: bigint, account: string | undefined, admin: string | undefined): Signer;

// This:
type SignerForParameters = {
  readonly role: Role;
  readonly chainId: bigint;
  readonly account?: string | undefined;
  readonly admin?: string | undefined;
};
function signerFor(params: SignerForParameters): Signer;
```

## 3. Move a repeated one-line check into a shared helper

When the same check appears more than once, such as "is this value a JSON object", write it once as a helper and call the helper.

```ts
// Not this, copied into every reader:
if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) fail(`Error: ${path} is not a JSON object.`);

// This, in utils.ts:
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
```

## 4. Make a shared helper of any low-level operation that repeats

When a low-level test, algorithm, or operation occurs more than once, and it would make sense in any project, make it a shared helper. Comparing two addresses, reading a JSON file, and parsing a hex number are examples. A step that belongs to one feature stays in that feature's file.

## 5. Put shared helpers where a reader looks for them

Put a shared helper in `utils.ts`. When a group of helpers shares a topic, give the topic its own file, such as `string.ts`, `fs.ts`, or `json.ts`, beside `utils.ts`.

Before you write a helper, search for one that already exists. Reuse it rather than write a second one.

## 6. Split a function longer than 200 lines

Split a function longer than 200 lines into functions that each do one logical step. Name each function by its step. Keep a long function only when no split gives steps that make sense alone, and say why in a comment above it.

## 7. Separate the steps of a block with blank lines

A block of dense lines with no blank line is not accepted. Put a blank line between the steps of a block: between reading a value and checking it, and between one check and the next. Combined with rules 3 and 4, a dense block often shrinks into a few helper calls.

Not this:

```ts
const path = CHAINS_CONFIG_PATH;
if (!existsSync(path)) fail(`Error: no chain allow-list at ${path}.`);
let raw: unknown;
try {
  raw = readJson<unknown>(path);
} catch {
  fail(`Error: ${path} is not valid JSON.`);
}
if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) fail(`Error: ${path} is not a JSON object.`);
const obj = raw as Record<string, unknown>;
for (const key of Object.keys(obj)) {
  if (key !== '//' && key !== 'allowedChains') fail(`Error: unknown key '${key}' in ${path}.`);
}
if (!Array.isArray(obj.allowedChains) || obj.allowedChains.length === 0) {
  fail(`Error: ${path} needs a non-empty "allowedChains" array.`);
}
```

This, with `readJsonObjectOrFail` and `rejectUnknownKeys` as shared helpers in `json.ts`:

```ts
const path = CHAINS_CONFIG_PATH;
const obj = readJsonObjectOrFail(path);

rejectUnknownKeys({
  obj,
  allowed: ['//', 'allowedChains'],
  path,
});

if (!Array.isArray(obj.allowedChains) || obj.allowedChains.length === 0) {
  fail(`Error: ${path} needs a non-empty "allowedChains" array.`);
}
```

## 8. Surround separator lines with blank lines

A separator is one line of `/` characters, at most 80 characters long. Put one blank line above it and one below it:

```ts
}

////////////////////////////////////////////////////////////////////////////////

export function preflight(ctx: Ctx): void {
```

A section title is a `// <Title>` line between two separator lines. Put one blank line above the block and one below it, and none inside it:

```ts
}

////////////////////////////////////////////////////////////////////////////////
// Journal
////////////////////////////////////////////////////////////////////////////////

export function recordJournal(ctx: Ctx): void {
```

## 9. Import types and values in separate statements

Import a type with `import type`, in its own statement. A statement that imports values imports no type, with or without the inline `type` keyword. When you need both from one module, write two statements.

```ts
// ✅
import type { Signer, SignerForParameters } from './signer';
import { signerFor } from './signer';

// ❌ inline `type` in a value import
import { signerFor, type Signer } from './signer';

// ❌ a type imported as if it were a value
import { signerFor, Signer } from './signer';
```

Suggestion: to have the tools enforce this rule, enable `verbatimModuleSyntax` in `tsconfig.json`, and the ESLint rule `@typescript-eslint/consistent-type-imports` with `fixStyle: 'separate-type-imports'`.

## 10. Put all `import type` statements together, before the value imports

Group every `import type` statement in one block at the top of the imports. The value imports follow. Do not mix the two kinds.

```ts
// ✅
import type { Signer } from './signer';
import { signerFor } from './signer';
import { readJson } from './json';

// ❌ a type import between value imports
import { signerFor } from './signer';
import type { Signer } from './signer';
import { readJson } from './json';
```

Suggestion: to have the tools enforce this rule, add this selector to ESLint's built-in `no-restricted-syntax` rule:

```js
{
  selector: "ImportDeclaration[importKind='value'] ~ ImportDeclaration[importKind='type']",
  message: 'Put every `import type` statement before the value imports.',
}
```

## 11. Add no ESLint plugin or helper beyond ESLint and `@typescript-eslint`

The only ESLint packages allowed in `devDependencies` are ESLint itself (`eslint`, `@eslint/*`) and the `@typescript-eslint` packages (`typescript-eslint`, `@typescript-eslint/*`). Use only the rules these packages ship. Do not add any other ESLint plugin, shared config, or helper, such as `eslint-plugin-import`, `eslint-plugin-prettier`, or `eslint-config-airbnb`.

When a rule in this file has no allowed ESLint rule to enforce it, check it by hand. Do not add a plugin for it.

## 12. Write the doc comment of a function or method on its own lines

A doc comment above a function or a method puts `/**`, the text, and `*/` each on their own line, even when the text fits on one line. This rule covers functions and methods only. A doc comment on a type, field, or constant may stay on one line.

```ts
// ✅
/**
 * Prints a report: problems and notes always, successes with `-vv`, the summary with `-v`.
 */
export function printReport(report: Report): void {

// ❌ a one-line doc comment on a function or method
/** Prints a report: problems and notes always, successes with `-vv`, the summary with `-v`. */
export function printReport(report: Report): void {
```

## 13. Keep every comment line within 120 columns

A comment line, counted from column 0 and indentation included, ends at column 119 at most. Wrap a longer comment onto more lines.

```ts
// ✅
/**
 * Prints a report: problems and notes always, successes with `-vv`, and the summary
 * with `-v`.
 */

// ❌ the line runs past column 119
/**
 * Prints a report: problems and notes always, successes with `-vv`, and the summary with `-v`, then exits with status 1.
 */
```

A line may go past column 119 only when the comment starts so far to the right, through deep indentation or after code on the same line, that its text cannot fit.

## 14. Write the imports as one block, with no blank line

Put no blank line between two import statements, not even between the `import type` block and the value imports, or between Node built-ins, packages, and local files.

```ts
// ✅
import type { CommandReport } from '../base/diagnostics.ts';
import { relative, resolve } from 'node:path';
import { inspectJsonSyntax } from '../base/checks/json-syntax.ts';

// ❌ blank lines inside the imports
import type { CommandReport } from '../base/diagnostics.ts';

import { relative, resolve } from 'node:path';

import { inspectJsonSyntax } from '../base/checks/json-syntax.ts';
```

## 15. Give every parameter and variable an explicit type

A parameter states its type, even where TypeScript would take it from the context: in a callback, in a method of an object literal, and in a destructured parameter. Name the type of a destructured parameter, as rule 2 does for any object argument.

```ts
// ❌ the parameters take their types from the context: the reader must look up SdkAdapter to know them
connect: async ({ publicClient, account, apiKey }) => {

// ✅
connect: async ({ publicClient, account, apiKey }: SdkConnectInput) => {

// ❌ the callback's parameter is untyped
const names = files.map((file) => file.name);

// ✅
const names = files.map((file: SampleFile) => file.name);
```

A variable states its type when its value does not show it on the same line: a `let` declared without a value, an empty array or object filled later, and a value of a call whose return type is not obvious from its name.

```ts
// ❌ what does this array hold?
const problems = [];
let folder;

// ✅
const problems: SdkProblem[] = [];
let folder: string | undefined;
```

Suggestion: to have the tools enforce the rule for parameters, add this selector to ESLint's built-in `no-restricted-syntax` rule. typescript-eslint's `typedef` rule did this job, but it is deprecated. Check the variables by hand.

```js
{
  selector:
    ':matches(ArrowFunctionExpression, FunctionExpression, FunctionDeclaration) > :matches(Identifier, ObjectPattern, ArrayPattern).params:not([typeAnnotation])',
  message: 'Give every parameter an explicit type, even in a callback.',
}
```

## 16. Write each field of a type, an interface, or an object literal on its own line

A `type` alias of an object type, an `interface`, and an object literal in code put each field on its own line, even when the whole object fits on one line. An object with a single field, such as `{ size: 32 }`, may stay on one line. An object literal passed as an argument or returned counts too, and so does an object nested in a field. An empty object may stay `{}`. A destructuring pattern, such as `({ account, apiKey }: SdkConnectInput)`, is not an object literal and may stay on one line.

The block below is flagged as `txt` instead of `js/ts` in order to prevent prettier from formatting it

```txt
// ✅
export type FheKeyDigestInput = {
  readonly kind: FheKeyKind;
  readonly bytes: Uint8Array;
};

// ✅ a single field may stay on one line
export interface SampleFile { readonly name: string }

const input: FheKeyDigestInput = {
  kind: "public",
  bytes,
};

rejectUnknownKeys({
  obj,
  allowed: ["//", "allowedChains"],
  path,
});

// ❌ the fields share one line: the reader must scan it to find each one
export type FheKeyDigestInput = { readonly kind: FheKeyKind; readonly bytes: Uint8Array };

// ❌ an object literal on one line, assigned or passed as an argument
const input: FheKeyDigestInput = { kind: "public", bytes };
rejectUnknownKeys({ obj, allowed: ["//", "allowedChains"], path });
```

Prettier keeps an object type or an object literal on several lines once a line break follows its `{`, but it collapses one written on a single line when it fits, and no allowed ESLint rule checks it. Write the break after `{` yourself and check by hand.

## 17. Prefer to name a type that describes the parameters of one function after that function

This is a preference, not a strict rule. Use another form when it reads better, and do not rewrite working code only to follow it.

When a type exists only to group the parameters of one function, prefer to:

- name it `<FunctionName>Parameters`, without the `_` of a private function: `_resolveKind` takes `ResolveKindParameters`;
- write it just above the function, and make every field `readonly`;
- export it when the function is exported;
- name the argument `params`, and unpack it on the first line of the body, not in the signature.

```ts
// Preferred
export type UserDecryptOneParameters = {
  readonly client: FhevmClient;
  readonly handle: Hex;
  readonly user: FhevmUser;
};

export async function userDecryptOne(params: UserDecryptOneParameters): Promise<TypedValueLike> {
  const { client, handle, user } = params;
  // ...
}

// Accepted, but the name does not lead to the function, and the signature gets long
export async function userDecryptOne({ client, handle, user }: DecryptInput): Promise<TypedValueLike> {
```

This does not apply to a type that has a meaning of its own or that is used elsewhere, such as `FhevmUser` or `PublicClient`. Such a type keeps its own name, and the argument is named after what it is: `user: FhevmUser`.
