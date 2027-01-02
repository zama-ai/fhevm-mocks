// What style-config.mjs asks of the TypeScript of this repository. The rules have their own tests, in guardrails/typescript-lint/.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ESLint } from 'eslint';

import plugin from './index.mjs';

describe('eslint-plugin-fhevm-devex/style-config.mjs', () => {
  const messages = async (code) => {
    const eslint = new ESLint({ overrideConfigFile: 'eslint-plugin-fhevm-devex/style-config.mjs' });
    const [result] = await eslint.lintText(code, { filePath: 'fhevm-npm/base/example.ts' });
    return result.messages.map(({ message }) => message);
  };

  it('accepts code in the style', async () => {
    const code =
      "import type { B } from './b.ts';\nimport { a } from './a.ts';\n\nexport const c = (x: B): B => a(x);\n";
    assert.deepEqual(await messages(code), []);
  });
  it('asks for `public` on methods and accessors only', async () => {
    const code =
      'export class A {\n  readonly f = 1;\n  constructor() {}\n  public m(): void {}\n  protected p(): void {}\n  #q(): void {}\n}\n';
    assert.deepEqual(await messages(code), []);
  });
  it('refuses each rule it states', async () => {
    const refuses = async (code, pattern) => assert.match((await messages(code)).join('\n'), pattern);
    await refuses("import { a } from './a.ts';\nimport type { B } from './b.ts';\n", /before the value imports/);
    await refuses("import { a, type B } from './a.ts';\n", /own `import type` statement/);
    await refuses('const f = [1].map((x) => x);\n', /explicit type/);
    await refuses('function f(a: string, b: string, c: string, d: string): void {}\n', /one typed object/);
    assert.deepEqual(await messages('function f(a: string, b: string, c: string): void {}\nexport { f };\n'), []);
    await refuses('type A = string | null;\n', /`undefined`/);
    const noModifier = /Missing accessibility modifier/;
    await refuses('export class A {\n  m(): void {}\n}\n', noModifier);
    await refuses('export class A {\n  static m(): void {}\n}\n', noModifier);
    await refuses('export class A {\n  get g(): number {\n    return 1;\n  }\n}\n', noModifier);
    await refuses(`// ${'x '.repeat(70)}\n`, /Maximum allowed is 119/);
  });
  it('turns on each rule of the style', async () => {
    const eslint = new ESLint({ overrideConfigFile: 'eslint-plugin-fhevm-devex/style-config.mjs' });
    const { rules } = await eslint.calculateConfigForFile('fhevm-npm/base/example.ts');
    // eslint.base.mjs turns these on, for each package.
    const elsewhere = ['forbidden-text', 'no-private-import', 'no-undeclared-import'];
    const off = Object.keys(plugin.rules).filter((name) => !Array.isArray(rules[`fhevm-devex/${name}`]));
    assert.deepEqual(off.sort(), elsewhere);
  });
});
