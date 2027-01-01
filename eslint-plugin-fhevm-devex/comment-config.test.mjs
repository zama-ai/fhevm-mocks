// What style-config.mjs asks of the comments of this repository. The rules have their own tests.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ESLint } from 'eslint';

describe('the tags, in TypeScript and JavaScript', () => {
  const eslint = new ESLint({ overrideConfigFile: 'eslint-plugin-fhevm-devex/style-config.mjs' });
  const rulesOf = async (filePath) => {
    const [{ messages }] = await eslint.lintText('// @until-tools check: x\n// @until-tool magic: x\nf();\n', {
      filePath,
    });
    return messages.map(({ ruleId, severity }) => [ruleId, severity]).sort();
  };
  const both = [
    ['comments/unknown-comment-tag', 2],
    ['comments/valid-until-tool', 2],
    ['comments/valid-until-tool', 2],
  ];

  for (const file of ['hardhat/v3/plugin/pkg/src/a.ts', 'fhevm-npm/base/a.ts', 'scripts/a.mjs', 'common/a.js'])
    it(`refuses a wrong tag in ${file}`, async () => assert.deepEqual(await rulesOf(file), both));
});

describe('the tags, in Solidity', () => {
  const eslint = new ESLint({ overrideConfigFile: 'eslint-plugin-fhevm-devex/style-config.mjs', warnIgnored: false });
  const lint = (filePath) => eslint.lintText('// @until-tools check: x\n// @until-tool magic: x\n', { filePath });

  for (const file of ['foundry/forge-fhevm-std/pkg/src/A.sol', 'hardhat/v3/e2e/contracts/A.sol'])
    it(`refuses a wrong tag in ${file}`, async () => {
      const [{ messages }] = await lint(file);
      assert.deepEqual(messages.map(({ ruleId, severity }) => [ruleId, severity]).sort(), [
        ['comments/unknown-comment-tag', 2],
        ['comments/valid-until-tool', 2],
        ['comments/valid-until-tool', 2],
      ]);
    });
  it('leaves the frozen and discontinued files alone', async () =>
    assert.deepEqual(await lint('hardhat/v2/e2e/contracts/A.sol'), []));
  it('reads the changed Solidity files', async () => {
    assert.notEqual(await eslint.calculateConfigForFile('a/B.sol'), undefined);
    assert.equal(await eslint.calculateConfigForFile('a/B.solx'), undefined);
  });
});

describe('the links, in every language', () => {
  const eslint = new ESLint({ overrideConfigFile: 'eslint-plugin-fhevm-devex/style-config.mjs', warnIgnored: false });
  const wrong = { link: 'Why.\n@see-code gone.ts#f', tool: '@until-tool x: y', letter: '@see-cod x' };

  for (const [file, mark] of [
    ['foundry/forge-fhevm-std/a.ts', '//'],
    ['foundry/forge-fhevm-std/a.mjs', '//'],
    ['foundry/forge-fhevm-std/pkg/src/A.sol', '//'],
    ['.github/workflows/a.yml', '#'],
    ['scripts/a.sh', '#'],
    ['Makefile', '#'],
  ])
    it(`refuses a wrong tag in ${file}`, async () => {
      for (const [text, rule] of [
        [wrong.link, 'valid-code-link'],
        [wrong.tool, 'valid-until-tool'],
        [wrong.letter, 'unknown-comment-tag'],
      ]) {
        const source = text.replace(/^/gm, `${mark} `);
        const [result] = await eslint.lintText(`${source}\n`, { filePath: file });
        const rules = result.messages.filter(({ severity }) => severity === 2).map(({ ruleId }) => ruleId);
        assert.ok(rules.includes(`comments/${rule}`), `${file}, ${rule}: ${JSON.stringify(result.messages)}`);
      }
    });
  it('accepts a link longer than a line', async () => {
    const link = `// Why.\n// @see-code ${'a/'.repeat(70)}b.ts#f 01234567\n`;
    const [{ messages }] = await eslint.lintText(link, { filePath: 'foundry/forge-fhevm-std/a.ts' });
    assert.deepEqual(
      messages.map(({ ruleId }) => ruleId),
      ['comments/valid-code-link'],
    );
  });
});
