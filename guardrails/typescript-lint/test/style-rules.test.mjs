// Run, from the root of the repository: node --test 'guardrails/typescript-lint/test/*.test.mjs'
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Linter, RuleTester } from 'eslint';
import prettier from 'prettier';
import tseslint from 'typescript-eslint';

import {
  exportedFunctionTypes,
  fieldPerLine,
  functionDocJsdoc,
  functionDocLines,
  importBlock,
  noNullType,
  objectArgument,
  privateFunctionPrefix,
  separateTypeImports,
  separatorLines,
  readonlyParameters,
  typedParameters,
  typedVariables,
  typeImportsFirst,
} from '../style-rules.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

/** @type {any} The rules are plain objects, without the types of ESLint. */
const ruleTester = new RuleTester({ languageOptions: { parser: tseslint.parser } });

ruleTester.run('import-block', importBlock, {
  valid: [
    "import a from 'a';\nimport b from 'b';\n\nconst c = 1;",
    "import a from 'a';\n\n// Why b.\nimport b from 'b';",
  ],
  invalid: [
    {
      code: "import a from 'a';\n\nimport b from 'b';",
      errors: [{ messageId: 'blank' }],
      output: "import a from 'a';\nimport b from 'b';",
    },
  ],
});

ruleTester.run('type-imports-first', typeImportsFirst, {
  valid: ["import type { A } from './a';\nimport { b } from './b';"],
  invalid: [
    {
      code: "import { b } from './b';\nconst c = 1;\nimport type { A } from './a';",
      errors: [{ messageId: 'refused', line: 3 }],
    },
  ],
});

ruleTester.run('typed-parameters', typedParameters, {
  valid: ['function f(a: string, { b }: B, [c]: C, d = 1, ...e: E[]): void {}', 'xs.map((x: number) => x);'],
  invalid: [
    { code: 'function f(a, { b }, [c]) {}', errors: Array(3).fill({ messageId: 'refused' }) },
    { code: 'xs.map((x) => x); class A { m(a) {} }', errors: Array(2).fill({ messageId: 'refused' }) },
    { code: 'xs.map((...args) => args);', errors: [{ messageId: 'refused' }] },
  ],
});

ruleTester.run('no-null-type', noNullType, {
  valid: ['type A = string | undefined; const a = null; let b: null;'],
  invalid: [{ code: 'type A = string | null;', errors: [{ messageId: 'refused' }] }],
});

ruleTester.run('function-doc-lines', functionDocLines, {
  valid: [
    '/* Not a doc. */\nfunction f() {}',
    // It belongs to the code before it, or to nothing.
    'const a = 1; /** The limit. */\nfunction f() {}',
    '/** About the file. */\n\nfunction f() {}',
    '/**\n * Doc.\n */\nexport function f() {}',
    '/** A constant may stay on one line. */\nconst a = 1;',
  ],
  invalid: [
    {
      code: '/** Doc. */\nexport function f() {}',
      errors: [{ messageId: 'oneLine' }],
      output: '/**\n * Doc.\n */\nexport function f() {}',
    },
    {
      code: 'class A {\n  /** Doc. */\n  m() {}\n}',
      errors: [{ messageId: 'oneLine' }],
      output: 'class A {\n  /**\n   * Doc.\n   */\n  m() {}\n}',
    },
  ],
});

ruleTester.run('field-per-line', fieldPerLine, {
  valid: [
    'const a = {};',
    // A single field may stay on the line.
    'const a = { b };',
    'type A = { b: string };',
    'interface A { b: string }',
    'const a = {\n  b,\n};',
    'const { a, b } = c;',
    'const f = ({ a }: { a: string }) => a;',
    'const f = ({ a, b }: { a: string; b: string }, c: C) => a;',
    'interface A {\n  b: string;\n}',
  ],
  invalid: [
    { code: 'const a = { b, c };', errors: [{ messageId: 'shared' }], output: 'const a = {\n b, c };' },
    {
      code: 'type A = { b: string; c: string };',
      errors: [{ messageId: 'shared' }],
      output: 'type A = {\n b: string; c: string };',
    },
    {
      code: 'interface A { b: string; c: string }',
      errors: [{ messageId: 'shared' }],
      output: 'interface A {\n b: string; c: string }',
    },
  ],
});

ruleTester.run('function-doc-jsdoc', functionDocJsdoc, {
  valid: [
    '/**\n * Doc.\n */\nfunction f() {}',
    'function f() {}',
    // After code: it belongs to that code.
    'const LIMIT = 1; // the limit\nfunction f() {}',
    'class A {\n  a = 1; // the limit\n  m() {}\n}',
    // With a link to other code, it stays plain: `comment-lint` refuses a link in JSDoc.
    '// Why.\n// @see-code a.ts#b 01234567\nfunction f() {}',
    '// Why.\n// @no-code decision\nexport type A = 1;',
    { code: '// Why.\n// @proof a.ts#b\nfunction f() {}', settings: { commentTags: { codeLink: '@proof' } } },
    // The comments of other tools.
    ...[
      '// prettier-ignore',
      '// biome-ignore lint: x',
      '// istanbul ignore next',
      '// v8 ignore next',
      '// c8 ignore next',
    ].map((marker) => `${marker}\nfunction f() {}`),
    '// #region x\nfunction f() {}',
    '// BEGIN x\nfunction f() {}',
    // A blank line: the comment is not about the function.
    '// About the file.\n\nfunction f() {}',
    '// About a constant.\nconst a = 1;',
    'function f() {\n  // A step.\n  return 1;\n}',
    // Markers and section titles.
    '// eslint-disable-next-line no-empty-function\nfunction f() {}',
    '/**\n * Doc.\n */\n// eslint-disable-next-line no-empty-function\nfunction f() {}',
    '// @ts-expect-error\nfunction f() {}',
    '////////\n// Title\n////////\nfunction f() {}',
    // Types.
    '/** Doc. */\ntype A = 1;',
    '// About the file.\n\ntype A = 1;',
    'type A = {\n  // About a field.\n  a: 1;\n};',
    '////////\n// Title\n////////\ninterface A {}',
  ],
  invalid: [
    {
      code: '// Why.\n// More: `a`.\nfunction f() {}',
      errors: [{ messageId: 'jsdoc' }],
      output: '/**\n * Why.\n * More: `a`.\n */\nfunction f() {}',
    },
    {
      code: '// Why.\nconst f = () => 1;',
      errors: [{ messageId: 'jsdoc' }],
      output: '/**\n * Why.\n */\nconst f = () => 1;',
    },
    {
      code: 'class A {\n  // Why.\n  m() {}\n}',
      errors: [{ messageId: 'jsdoc' }],
      output: 'class A {\n  /**\n   * Why.\n   */\n  m() {}\n}',
    },
    // Reported, but left to the author.
    { code: '// Why.\nexport function f() {}', errors: [{ messageId: 'exported' }], output: null },
    { code: '// Why.\n// @ts-expect-error\nfunction f() {}', errors: [{ messageId: 'jsdoc' }], output: null },
    { code: '/**\n * Doc.\n */\n// Why.\nfunction f() {}', errors: [{ messageId: 'jsdoc' }], output: null },
    { code: '// Why.\nfunction f() {}\nexport { f };', errors: [{ messageId: 'exported' }], output: null },
    { code: 'export class A {\n  // Why.\n  m() {}\n}', errors: [{ messageId: 'exported' }], output: null },
    {
      code: 'export class A {\n  // Why.\n  #m() {}\n}',
      errors: [{ messageId: 'jsdoc' }],
      output: 'export class A {\n  /**\n   * Why.\n   */\n  #m() {}\n}',
    },
    {
      code: '// Why.\n// More.\ntype A = 1;',
      errors: [{ messageId: 'type' }],
      output: '/**\n * Why.\n * More.\n */\ntype A = 1;',
    },
    {
      code: '// Why.\ninterface A {}',
      errors: [{ messageId: 'type' }],
      output: '/**\n * Why.\n */\ninterface A {}',
    },
    { code: '// Why.\nexport type A = 1;', errors: [{ messageId: 'exportedType' }], output: null },
    { code: '// Why.\nexport interface A {}', errors: [{ messageId: 'exportedType' }], output: null },
    { code: '// Why.\ntype A = 1;\nexport type { A };', errors: [{ messageId: 'exportedType' }], output: null },
    { code: '/* Why. */\nfunction f() {}', errors: [{ messageId: 'jsdoc' }], output: null },
    {
      code: 'export class A {\n  // Why.\n  private m() {}\n}',
      errors: [{ messageId: 'jsdoc' }],
      output: 'export class A {\n  /**\n   * Why.\n   */\n  private m() {}\n}',
    },
    // A link only looks like one in a sentence, and the default name is free when another replaces it.
    { code: '// See @see-code.\nexport function f() {}', errors: [{ messageId: 'exported' }], output: null },
    {
      code: '// Why.\n// @see-code x\nexport function f() {}',
      settings: { commentTags: { codeLink: '@proof' } },
      errors: [{ messageId: 'exported' }],
      output: null,
    },
    { code: '// A glob: a/**/b.\nfunction f() {}', errors: [{ messageId: 'jsdoc' }], output: null },
  ],
});

ruleTester.run('function-doc-jsdoc, with the markers of the repository', functionDocJsdoc, {
  valid: [{ code: '// my-tool: constants\nfunction f() {}', options: [{ markers: ['my-tool'] }] }],
  invalid: [
    {
      code: '// my-tool: constants\nfunction f() {}',
      errors: [{ messageId: 'jsdoc' }],
      output: '/**\n * my-tool: constants\n */\nfunction f() {}',
    },
    {
      code: '// Why.\n// my-tool: constants\nfunction f() {}',
      options: [{ markers: ['my-tool'] }],
      errors: [{ messageId: 'jsdoc' }],
      output: null,
    },
  ],
});

const refused = (max) => [{ messageId: 'refused', data: { max } }];

ruleTester.run('object-argument', objectArgument, {
  valid: ['function f(a, b, c) {}', { code: 'function f(a, b, c, d) {}', options: [{ max: 4 }] }],
  invalid: [
    { code: 'function f(a, b, c, d) {}', errors: refused(3) },
    { code: 'function f(a) {}', options: [{ max: 0 }], errors: refused(0) },
  ],
});

const hidden = (name) => ({ messageId: 'hidden', data: { name } });

ruleTester.run('exported-function-types', exportedFunctionTypes, {
  valid: [
    'export type A = { a: 1 };\nexport function f(a: A): A { return a; }',
    'type A = 1;\nexport type { A };\nexport function f(a: A) {}',
    // The function is private.
    'type A = 1;\nfunction f(a: A): A { return a; }',
    // Another file defines it.
    "import type { A } from './a.ts';\nexport function f(a: A): Promise<A> {}",
    // Used only in the body.
    'type A = 1;\nexport function f() { const a: A = 1; return a; }',
    // A type parameter with the name of a hidden type.
    'type T = 1;\nexport function f<T>(a: T): T { return a; }',
    // Methods.
    'type A = 1;\nexport class C { constructor(private a: A) {} m(a: A) {} }',
  ],
  invalid: [
    { code: 'type A = 1;\nexport function f(): Promise<A> {}', errors: [hidden('A')] },
    { code: 'interface A { a: 1 }\nexport function f({ a }: A) {}', errors: [hidden('A')] },
    { code: 'class A {}\nenum B { X }\nexport function f(a: A, b: B) {}', errors: [hidden('A'), hidden('B')] },
    { code: 'type A = 1;\nexport function f(a: A = 1, ...b: A[]): A {}', errors: [hidden('A')] },
    { code: 'type A = 1;\ntype B = 2;\nexport const f = (a: A): B => 2;', errors: [hidden('A'), hidden('B')] },
    { code: 'type A = 1;\nfunction f(a: A) {}\nexport { f };', errors: [hidden('A')] },
    { code: 'type A = 1;\nexport function f<T extends A>(a: T) {}', errors: [hidden('A')] },
  ],
});

const mutable = (name) => ({ messageId: 'mutable', data: { name } });

ruleTester.run('readonly-parameters', readonlyParameters, {
  valid: [
    'type P = { readonly a: 1 };\nfunction f(params: P) {}',
    // No function takes it.
    'type State = { a: 1 };\nconst s: State = { a: 1 };',
    'type R = { a: 1 };\nfunction f(): R { return { a: 1 }; }',
    'function f(params: Readonly<{ a: 1 }>) {}',
    'type P = { m(): void };\nfunction f(params: P) {}',
    // Only the fields of the object, not what they hold.
    'type A = { b: 1 };\ntype P = { readonly a: A; readonly c: { d: 1 } };\nfunction f(params: P) {}',
    // The function fills the object for its caller.
    'type T = { a: number; b: number };\nfunction f(into: T) { into.a += 1; into.b++; }',
    "type T = { 'a-b': number };\nfunction f(into: T) { into['a-b'] = 1; }",
  ],
  invalid: [
    {
      code: 'type P = { readonly a: 1; b: 2 };\nfunction f(params: P) {}',
      errors: [mutable('b')],
      output: 'type P = { readonly a: 1; readonly b: 2 };\nfunction f(params: P) {}',
    },
    // A write at an unknown place says nothing about a field.
    {
      code: "type P = { 'a-b': 1 };\nfunction f(params: P) { xs[i] = 1; }",
      errors: [mutable("'a-b'")],
      output: "type P = { readonly 'a-b': 1 };\nfunction f(params: P) { xs[i] = 1; }",
    },
    // Writing to its own field says nothing about the parameter.
    {
      code: 'class C { a = 0; m(args: { a: number }) { this.a = args.a; } }',
      errors: [mutable('a')],
      output: 'class C { a = 0; m(args: { readonly a: number }) { this.a = args.a; } }',
    },
    // By its name alone: the function may be in another file.
    {
      code: 'export type FParameters = { a?: 1 };',
      errors: [mutable('a')],
      output: 'export type FParameters = { readonly a?: 1 };',
    },
    {
      code: 'interface P { a: 1 }\nconst f = ({ a }: P) => a;',
      errors: [mutable('a')],
      output: 'interface P { readonly a: 1 }\nconst f = ({ a }: P) => a;',
    },
    {
      code: 'class C { m(args: { a: 1 }) {} }',
      errors: [mutable('a')],
      output: 'class C { m(args: { readonly a: 1 }) {} }',
    },
    {
      code: 'interface I { m(args: { a: 1 }): void }',
      errors: [mutable('a')],
      output: 'interface I { m(args: { readonly a: 1 }): void }',
    },
    {
      code: 'type A = { a: 1 };\ntype P = A & { b: 2 };\nfunction f(params: P = x) {}',
      errors: [mutable('a'), mutable('b')],
      output: 'type A = { readonly a: 1 };\ntype P = A & { readonly b: 2 };\nfunction f(params: P = x) {}',
    },
  ],
});

const mixed = [{ messageId: 'mixed' }];

ruleTester.run('typed-variables', typedVariables, {
  valid: [
    'let a: string | undefined;',
    'let a = 1;',
    'const a: string[] = [];',
    'const a: Record<string, string> = {};',
    'const a = [] as string[];',
    'const a = [1];',
    'for (let a of b) {}',
    'for (let a in b) {}',
    'f([], {});',
  ],
  invalid: [
    { code: 'let a;', errors: [{ messageId: 'refused' }] },
    { code: 'let a: string, b;', errors: [{ messageId: 'refused' }] },
    { code: 'function f() { let a; }', errors: [{ messageId: 'refused' }] },
    { code: 'const a = [];', errors: [{ messageId: 'refused' }] },
    { code: 'const a = {};', errors: [{ messageId: 'refused' }] },
  ],
});

const SEPARATOR = '/'.repeat(80);
const TITLE = `${SEPARATOR}\n// Title\n${SEPARATOR}`;

ruleTester.run('separator-lines', separatorLines, {
  valid: [
    `f();\n\n${SEPARATOR}\n\ng();`,
    `f();\n\n${TITLE}\n\ng();`,
    // The first and the last lines of a file.
    TITLE,
    `${TITLE}\n`,
    // Two sections in a row.
    `${TITLE}\n\n// Text.\n\n${TITLE}\n\ng();`,
    // Prettier removes a blank line just inside a pair of brackets.
    `class A {\n  ${SEPARATOR}\n\n  a = 1;\n\n  ${SEPARATOR}\n}`,
    // Not a separator: a text, a short comment, a comment after code.
    `const a = \`\nb\n${SEPARATOR}\nc\n\`;`,
    'f();\n////\ng();',
    'f(); //////////\ng();',
  ],
  invalid: [
    {
      code: `f();\n${SEPARATOR}\ng();`,
      errors: [
        { messageId: 'blank', data: { side: 'above' } },
        { messageId: 'blank', data: { side: 'below' } },
      ],
      output: `f();\n\n${SEPARATOR}\n\ng();`,
    },
    {
      code: `f();\n\n${TITLE}\n// Text.\n// More.\ng();`,
      errors: [{ messageId: 'blank', line: 5 }],
      output: `f();\n\n${TITLE}\n\n// Text.\n// More.\ng();`,
    },
    {
      code: `f();\n${TITLE}\n\ng();`,
      errors: [{ messageId: 'blank', line: 2 }],
      output: `f();\n\n${TITLE}\n\ng();`,
    },
    // The author chooses where the title ends.
    {
      code: `${SEPARATOR}\n// Title\n//\n// Text.\n${SEPARATOR}\n\ng();`,
      errors: [{ messageId: 'title', line: 1 }],
      output: null,
    },
    {
      code: `f();\n\n${SEPARATOR}//\n\ng();`,
      errors: [{ messageId: 'long' }],
      output: `f();\n\n${SEPARATOR}\n\ng();`,
    },
  ],
});

ruleTester.run('separate-type-imports', separateTypeImports, {
  valid: ["import { a } from 'a';", "import type { A } from 'a';", "import type { A } from 'a';\nimport b from 'b';"],
  invalid: [
    {
      code: "import { a, type B, c } from 'a';",
      errors: mixed,
      output: "import type { B } from 'a';\nimport { a, c } from 'a';",
    },
    { code: "import { type A, type B } from 'a';", errors: mixed, output: "import type { A, B } from 'a';" },
    {
      code: "import a, { type B as C } from 'a';",
      errors: mixed,
      output: "import type { B as C } from 'a';\nimport a from 'a';",
    },
    {
      code: "import a, { b as c, type D } from 'a';",
      errors: mixed,
      output: "import type { D } from 'a';\nimport a, { b as c } from 'a';",
    },
    // A comment inside the statement: left to the author.
    { code: "import {\n  a, // Why a.\n  type B,\n} from 'a';", errors: mixed, output: null },
  ],
});

const prefix = (name) => ({ messageId: 'prefix', data: { name } });

ruleTester.run('private-function-prefix', privateFunctionPrefix, {
  valid: [
    'function _f() {}',
    'const _f = () => 1;',
    'export function f() {}',
    'export const f = () => 1;',
    'export default function f() {}',
    // Exported further down.
    'function f() {}\nexport { f };',
    'function f() {}\nexport { f as g };',
    'function f() {}\nexport default f;',
    'function f() {}\nexport = f;',
    // Not functions of the module.
    'export function f() { function g() {} const h = () => g(); return h; }',
    'class A { m() {} }',
    'const a = 1;',
  ],
  invalid: [
    { code: 'function f() {}', errors: [prefix('f')] },
    { code: 'async function f() {}\nexport function g() { return f(); }', errors: [prefix('f')] },
    { code: 'const f = () => 1;', errors: [prefix('f')] },
    { code: 'const f = function () {};', errors: [prefix('f')] },
    // Another module exports a function of that name: this one is still private.
    { code: "function f() {}\nexport { f } from './a.ts';", errors: [prefix('f')] },
  ],
});

describe('field-per-line and Prettier', () => {
  const eslint = new Linter();
  /** @type {any} */
  const config = {
    languageOptions: { parser: tseslint.parser },
    plugins: { style: { rules: { 'field-per-line': fieldPerLine } } },
    rules: { 'style/field-per-line': 'error' },
  };
  const FIELDS = '{ a: string; b: string }';
  const cases = {
    'a function': `function f(args: ${FIELDS}): void {}`,
    'an arrow function': `const f = (args: ${FIELDS}): void => {};`,
    'a method': `class A {\n  m(args: ${FIELDS}): void {}\n}`,
    'a method of a type': `type A = {\n  m(args: ${FIELDS}): void;\n};`,
    'a function type': `type F = (args: ${FIELDS}) => void;`,
    'two parameters': `function f(x: string, args: ${FIELDS}): void {}`,
    'a type': `type A = ${FIELDS};`,
  };
  for (const [name, code] of Object.entries(cases))
    it(`agree on ${name}`, async () => {
      const { output } = eslint.verifyAndFix(code, config);
      const formatted = await prettier.format(output, { parser: 'typescript', singleQuote: true });
      assert.deepEqual(eslint.verify(formatted, config), []);
    });
});
