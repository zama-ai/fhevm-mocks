// Run: node --test eslint-plugin-fhevm-devex/*.test.mjs (from the workspace root).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ESLint, RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

import { unknownCommentTag, validUntilTool } from './comment-tags.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parser: tseslint.parser } });
const WHY = '// Each suite has its own port, or two suites fail at random.';

ruleTester.run('valid-until-tool', validUntilTool, {
  valid: [
    ...['design', 'generate', 'lint', 'check', 'test'].map(
      (kind) => `${WHY}\n// @until-tool ${kind}: compare the ports\nf();`,
    ),
    // In the JSDoc of a function, on one line or more.
    '/**\n * Why.\n * @param a The port.\n * @until-tool check: compare the ports\n */\nfunction f(a) {}',
    '/*\n  Why.\n  @until-tool check: compare the ports\n*/\nf();',
    // Two tools, a second tag, a text in backticks, Windows line ends.
    `${WHY}\n// @until-tool check: compare the ports\n// @until-tool test: start two suites\nf();`,
    `${WHY}\n// @see-code a.ts#b\n// @until-tool check: compare the ports\nf();`,
    `${WHY}\n// @until-tool lint: \`no-port\`\nf();`,
    `${WHY}\r\n// @until-tool check: compare the ports\r\nf();`,
    // Indented, in a function.
    'function f() {\n  // Why.\n  // @until-tool test: run both\n  g();\n}',
    // Only a mention, a string, or another word.
    '// Mark it with `@until-tool`.\nf();',
    "const a = '// @until-tool';",
    '// @until-toolbox\nf();',
    '#!/usr/bin/env node\nf();',
  ],
  invalid: [
    { code: `${WHY}\n// @until-tool\nf();`, errors: [{ messageId: 'form', line: 2, column: 4, endColumn: 15 }] },
    { code: `${WHY}\n// @until-tool check\nf();`, errors: [{ messageId: 'form' }] },
    { code: `${WHY}\n// @until-tool check:\nf();`, errors: [{ messageId: 'form' }] },
    { code: `${WHY}\n// @until-tool: check\nf();`, errors: [{ messageId: 'form' }] },
    { code: '/** Why.\n * @until-tool check: */\nf();', errors: [{ messageId: 'form', line: 2 }] },
    { code: `${WHY}\n// @until-tool magic: x\nf();`, errors: [{ messageId: 'kind', data: { kind: 'magic' } }] },
    { code: `${WHY}\n// @until-tool Check: x\nf();`, errors: [{ messageId: 'kind', data: { kind: 'Check' } }] },
    // No reason above: nothing, a blank line, another tag, a comment for a tool, a comment after code.
    { code: '// @until-tool check: x\nf();', errors: [{ messageId: 'sentence' }] },
    { code: `${WHY}\n\n// @until-tool check: x\nf();`, errors: [{ messageId: 'sentence' }] },
    { code: '// @see-code a.ts#b\n// @until-tool check: x\nf();', errors: [{ messageId: 'sentence' }] },
    {
      code: '// eslint-disable-next-line no-undef\n// @until-tool check: x\nf();',
      errors: [{ messageId: 'sentence' }],
    },
    { code: 'f(); // Why.\n// @until-tool check: x\ng();', errors: [{ messageId: 'sentence' }] },
    { code: '// Why. @until-tool check: x\nf();', errors: [{ messageId: 'ownLine', line: 1, column: 9 }] },
    { code: 'f(); // @until-tool', errors: [{ messageId: 'form' }, { messageId: 'sentence' }] },
  ],
});

const misspelled = (name, tag) => ({ messageId: 'misspelled', data: { name, tag } });

ruleTester.run('unknown-comment-tag', unknownCommentTag, {
  valid: [
    `${WHY}\n// @until-tool check: x\nf();`,
    // Tags of other tools, and names that look a little like ours.
    '/**\n * @param a A.\n * @returns B.\n * @see c\n * @remarks D.\n * @internal\n * @example\n */\nfunction f(a) {}',
    '// @ts-expect-error\nf();',
    '// @node is a word.\n// @code too.\nf();',
    // In a sentence, in backticks, in a string.
    '// Write `@see-code` later.\n// `@until-tools`\nf();',
    "const a = '@until-tools';",
  ],
  invalid: [
    ...[
      '@until-tools',
      '@untilTool',
      '@Until-Tool',
      '@until_tool',
      '@util-tool',
      '@until',
      '@until-tol',
      'until-tool',
    ].map((name) => ({ code: `// Why.\n// ${name} check: x\nf();`, errors: [misspelled(name, '@until-tool')] })),
    ...['@seecode', '@see_code', '@see-codes'].map((name) => ({
      code: `// ${name} a.ts#b\nf();`,
      errors: [misspelled(name, '@see-code')],
    })),
    {
      code: '/**\n * Why.\n * @nocode decision\n */\nf();',
      errors: [{ ...misspelled('@nocode', '@no-code'), line: 3, column: 4 }],
    },
    { code: '// @see-code a.ts#b\nf();', errors: [{ messageId: 'notYet', data: { name: '@see-code' } }] },
    { code: '// @no-code decision\nf();', errors: [{ messageId: 'notYet', data: { name: '@no-code' } }] },
  ],
});

describe('the style configuration', () => {
  const eslint = new ESLint({ overrideConfigFile: 'eslint-plugin-fhevm-devex/style-config.mjs' });
  const rulesOf = async (filePath) => {
    const [{ messages }] = await eslint.lintText('// @until-tools check: x\n// @until-tool magic: x\nf();\n', {
      filePath,
    });
    return messages.map(({ ruleId, severity }) => [ruleId, severity]).sort();
  };
  const both = [
    ['fhevm-devex/unknown-comment-tag', 2],
    ['fhevm-devex/valid-until-tool', 2],
    ['fhevm-devex/valid-until-tool', 2],
  ];

  for (const file of ['hardhat/v3/plugin/pkg/src/a.ts', 'fhevm-npm/base/a.ts', 'scripts/a.mjs', 'common/a.js'])
    it(`refuses a wrong tag in ${file}`, async () => assert.deepEqual(await rulesOf(file), both));
});
