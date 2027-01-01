// Run: node --test eslint-plugin-fhevm-devex/*.test.mjs (from the workspace root).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ESLint, RuleTester } from 'eslint';

import { unknownCommentTag, validUntilTool } from './comment-tags.mjs';
import plugin from './index.mjs';
import { isLinted } from './lint-style.mjs';
import { solidityComments } from './solidity-comments.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  plugins: { 'fhevm-devex': plugin },
  language: 'fhevm-devex/solidity-comments',
});
const WHY = '// The proxy reads this slot, so it must not move.';

describe('the comments of a Solidity source', () => {
  const values = (text) => solidityComments(text).map(({ type, value }) => [type, value]);

  it('finds each kind of comment', () =>
    assert.deepEqual(values('// a\n/// b\n/* c */ uint x; // d\n/** e\n * f */'), [
      ['Line', ' a'],
      ['Line', '  b'],
      ['Block', ' c '],
      ['Line', ' d'],
      ['Block', '* e\n * f '],
    ]));
  it('ignores a comment in a string, and a quote in a comment', () => {
    assert.deepEqual(values('string a = "// x"; string b = \'/* y */\';'), []);
    assert.deepEqual(values('string a = "\\"// x";\nbytes b = hex"00"; // c'), [['Line', ' c']]);
    assert.deepEqual(values("// don't\nstring a = 'x'; // b"), [
      ['Line', " don't"],
      ['Line', ' b'],
    ]);
  });
  it('ignores a comment that is inside another one', () => {
    assert.deepEqual(values('// a /* b\nuint x;'), [['Line', ' a /* b']]);
    assert.deepEqual(values('/* a // b */ uint x;'), [['Block', ' a // b ']]);
  });
  it('gives the place, whatever the line ends', () => {
    for (const end of ['\n', '\r\n', '\r']) {
      const text = `uint x;${end}  /* a${end} b */ // c`;
      const [block, line] = solidityComments(text);
      assert.deepEqual(block.loc, { start: { line: 2, column: 2 }, end: { line: 3, column: 5 } });
      assert.deepEqual(line.loc, { start: { line: 3, column: 6 }, end: { line: 3, column: 10 } });
      assert.equal(text.slice(...line.range), '// c');
    }
  });
});

ruleTester.run('valid-until-tool, in Solidity', validUntilTool, {
  valid: [
    `contract A {\n    ${WHY}\n    // @until-tool check: compare the slots\n    uint256 a;\n}`,
    `${WHY}\r\n// @until-tool check: compare the slots\r\nuint256 constant A = 1;`,
    '/*\n * Why.\n * @until-tool test: read the slot\n */\ncontract A {}',
    '/// Why.\n/// @until-tool test: read the slot\ncontract A {}',
    'contract A { string a = "// @until-tool"; }',
    // Not valid Solidity: the compiler reports it, not these rules.
    'contract {',
    '',
  ],
  invalid: [
    {
      code: `contract A {\n    ${WHY}\n    // @until-tool magic: x\n    uint256 a;\n}`,
      errors: [{ messageId: 'kind', data: { kind: 'magic' }, line: 3, column: 8, endColumn: 19 }],
    },
    { code: `${WHY}\n// @until-tool check\ncontract A {}`, errors: [{ messageId: 'form' }] },
    { code: '/// Why.\n/// @until-tool\ncontract A {}', errors: [{ messageId: 'form', line: 2, column: 5 }] },
    { code: '// @until-tool check: x\ncontract A {}', errors: [{ messageId: 'sentence' }] },
    {
      code: '// forge-lint: disable-next-line(unsafe-typecast)\n// @until-tool check: x\ncontract A {}',
      errors: [{ messageId: 'sentence' }],
    },
    { code: '// Why. @until-tool check: x\ncontract A {}', errors: [{ messageId: 'ownLine' }] },
  ],
});

ruleTester.run('unknown-comment-tag, in Solidity', unknownCommentTag, {
  valid: [
    // NatSpec, and the tags of other tools.
    '/// @title A\n/// @notice B\n/// @dev C\n/// @custom:remarks D\n/// @custom:storage-location erc7201:a\n/// @inheritdoc E\ncontract A {}',
    '/**\n * @param a A.\n * @return b B.\n */',
    '// solhint-disable-next-line no-empty-blocks\n// slither-disable-next-line all\ncontract A {}',
    `${WHY}\n// @until-tool check: x\ncontract A {}`,
  ],
  invalid: [
    {
      code: 'contract A {\n    // @until-tools check: x\n    uint256 a;\n}',
      errors: [{ messageId: 'misspelled', data: { name: '@until-tools', tag: '@until-tool' }, line: 2, column: 8 }],
    },
    { code: '// @see-code A.sol#b\ncontract A {}', errors: [{ messageId: 'notYet' }] },
    { code: '/// @nocode decision\ncontract A {}', errors: [{ messageId: 'misspelled', line: 1, column: 5 }] },
  ],
});

describe('the style configuration, for Solidity', () => {
  const eslint = new ESLint({ overrideConfigFile: 'eslint-plugin-fhevm-devex/style-config.mjs', warnIgnored: false });
  const lint = (filePath) => eslint.lintText('// @until-tools check: x\n// @until-tool magic: x\n', { filePath });

  for (const file of ['foundry/forge-fhevm-std/pkg/src/A.sol', 'hardhat/v3/e2e/contracts/A.sol'])
    it(`refuses a wrong tag in ${file}`, async () => {
      const [{ messages }] = await lint(file);
      assert.deepEqual(messages.map(({ ruleId, severity }) => [ruleId, severity]).sort(), [
        ['fhevm-devex/unknown-comment-tag', 2],
        ['fhevm-devex/valid-until-tool', 2],
        ['fhevm-devex/valid-until-tool', 2],
      ]);
    });
  it('leaves the frozen and discontinued files alone', async () =>
    assert.deepEqual(await lint('hardhat/v2/e2e/contracts/A.sol'), []));
  it('reads the changed Solidity files', () => {
    assert.ok(isLinted('a/B.sol'));
    assert.ok(!isLinted('a/B.solx'));
  });
});
