// Run: node --test 'guardrails/comment-lint/test/*.test.mjs'
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { RuleTester } from 'eslint';

import { unknownCommentTag, validUntilTool } from '../comment-tags.mjs';
import plugin from '../index.mjs';
import { solidityComments } from '../solidity-comments.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

/** @type {any} The rules are plain objects, without the types of ESLint. */
const ruleTester = new RuleTester({
  plugins: { comments: /** @type {any} */ (plugin) },
  language: 'comments/solidity-comments',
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
      /** @type {any[]} */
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
    // solc does not compile it.
    {
      filename: 'A.sol',
      code: '/// Why.\n/// @until-tool test: read the slot\ncontract A {}',
      errors: [{ messageId: 'solidityDoc' }],
    },
  ],
});

ruleTester.run('unknown-comment-tag, in Solidity', unknownCommentTag, {
  valid: [
    // NatSpec, and the tags of other tools.
    '/// @title A\n/// @notice B\n/// @dev C\n/// @custom:remarks D\n/// @custom:storage-location erc7201:a\n/// @inheritdoc E\ncontract A {}',
    '/**\n * @param a A.\n * @return b B.\n */',
    '// solhint-disable-next-line no-empty-blocks\n// slither-disable-next-line all\ncontract A {}',
    `${WHY}\n// @until-tool check: x\n// @see-code A.sol#b\ncontract A {}`,
  ],
  invalid: [
    {
      code: 'contract A {\n    // @until-tools check: x\n    uint256 a;\n}',
      errors: [{ messageId: 'misspelled', data: { name: '@until-tools', tag: '@until-tool' }, line: 2, column: 8 }],
    },
    { code: '/// @nocode decision\ncontract A {}', errors: [{ messageId: 'misspelled', line: 1, column: 5 }] },
  ],
});
