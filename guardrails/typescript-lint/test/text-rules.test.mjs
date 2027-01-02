// Run, from the root of the repository: node --test 'guardrails/typescript-lint/test/*.test.mjs'
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Linter, RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

import { forbiddenText } from '../text-rules.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

/** An old product name, in comments. */
const product = {
  pattern: String.raw`\bOldShop\b`,
  in: ['comments'],
  message: "'{{name}}' is the old name. Write `NewShop`, or `{{name}}` between backticks.",
  refuses: ['The cart of OldShop.'],
  accepts: ['The cart of NewShop.'],
};
/** A ticket, in comments and strings. */
const ticket = {
  pattern: String.raw`\bTICKET-\d+\b`,
  in: ['comments', 'strings'],
  message: '{{name}}: give the reason instead.',
  refuses: ['See TICKET-12.'],
  accepts: ['See the license.'],
};

const ruleTester = new RuleTester({ languageOptions: { parser: tseslint.parser } });
const withTexts = (forbiddenTexts) => (code) => ({ code, settings: { forbiddenText: forbiddenTexts } });
const found = (...names) => names.map((name) => ({ message: `${name}: give the reason instead.` }));

ruleTester.run('forbidden-text, in comments', forbiddenText, {
  valid: ["const a = 'OldShop';", 'const OldShop = 1;', '// NewShop', 'const a = `OldShop`;'].map(
    withTexts({ product }),
  ),
  invalid: [
    {
      ...withTexts({ product })('const a = 1; // on OldShop'),
      errors: [
        {
          message: "'OldShop' is the old name. Write `NewShop`, or `OldShop` between backticks.",
          line: 1,
          column: 20,
          endColumn: 27,
        },
      ],
    },
    // Backticks allow nothing by default.
    { ...withTexts({ product })('/** Of `OldShop`. */'), errors: 1 },
    { ...withTexts({ product })('// AUTO-GENERATED\n// OldShop'), errors: 1 },
    { ...withTexts({ product })('/*\n * OldShop\n * and OldShop\n */'), errors: 2 },
  ],
});

ruleTester.run('forbidden-text, in comments and strings', forbiddenText, {
  valid: ['const a = TICKET - 12;', "const a = 'OTHER_TICKET-12';", 'const a = 12;'].map(withTexts({ ticket })),
  invalid: [
    { ...withTexts({ ticket })('// TICKET-1, TICKET-2'), errors: found('TICKET-1', 'TICKET-2') },
    { ...withTexts({ ticket })("f('a TICKET-1');"), errors: [{ ...found('TICKET-1')[0], line: 1, column: 6 }] },
    { ...withTexts({ ticket })('f(`${a} TICKET-1`);'), errors: found('TICKET-1') },
    // The letter of an escape is not the start of a word.
    { ...withTexts({ ticket })("f('a\\nTICKET-1');"), errors: [{ ...found('TICKET-1')[0], column: 7 }] },
    { ...withTexts({ ticket })('f(`a\\x41TICKET-1`);'), errors: found('TICKET-1') },
    // Two texts, each with its own places.
    { ...withTexts({ product, ticket })("// OldShop, TICKET-1\nf('OldShop TICKET-2');"), errors: 3 },
  ],
});

ruleTester.run('forbidden-text, with what an entry allows', forbiddenText, {
  valid: [
    withTexts({ product: { ...product, allowInBackticks: true } })('// The folder `OldShop/src`.'),
    ...['// DO NOT EDIT', '// AUTO-GENERATED', '/** @generated */', '#!/usr/bin/env node\n// DO NOT EDIT'].map(
      (header) => withTexts({ product: { ...product, skipGeneratedFiles: true } })(`${header}\nf();\n// OldShop`),
    ),
    withTexts({ product: { ...product, allow: ['before OldShop closed'] } })('// It was before OldShop closed.'),
  ],
  invalid: [
    {
      ...withTexts({ product: { ...product, allowInBackticks: true } })('// `OldShop` and OldShop'),
      errors: [{ message: /OldShop/, column: 18 }],
    },
    // Only the first comment is a header.
    { ...withTexts({ product: { ...product, skipGeneratedFiles: true } })('// OldShop\n// DO NOT EDIT'), errors: 1 },
    {
      ...withTexts({ product: { ...product, allow: ['before OldShop closed'] } })(
        '// It was before OldShop closed, and OldShop is back.',
      ),
      errors: [{ message: /OldShop/, column: 38 }],
    },
    // Not a header: it comes after code.
    {
      ...withTexts({ product: { ...product, skipGeneratedFiles: true } })(
        'f(); // DO NOT EDIT the next line\n// OldShop',
      ),
      errors: 1,
    },
    { ...withTexts({ product: { ...product, ignoreCase: true } })('// oldshop'), errors: 1 },
    // In a template string, backticks are the limits of the string.
    { ...withTexts({ ticket: { ...ticket, allowInBackticks: true } })('f(`TICKET-1`);'), errors: 1 },
  ],
});

describe('the settings of forbidden-text', () => {
  const lint = (settings, filename = 'a.js', blocks = []) =>
    new Linter().verify(
      '// OldShop, TICKET-1',
      [{ plugins: { t: { rules: { r: forbiddenText } } }, settings, rules: { 't/r': 'error' } }, ...blocks],
      { filename },
    );
  const stops = (entry, message) => assert.throws(() => lint({ forbiddenText: { product: entry } }), message);

  it('keep the texts of two blocks', () => {
    const second = { files: ['pkg/**'], settings: { forbiddenText: { ticket } } };
    assert.equal(lint({ forbiddenText: { product } }, 'a.js', [second]).length, 1);
    assert.equal(lint({ forbiddenText: { product } }, 'pkg/a.js', [second]).length, 2);
  });
  it('must give a text: the rule would refuse nothing', () => {
    assert.throws(() => lint({}), /gives no text/);
    assert.throws(() => lint({ forbiddenText: {} }), /gives no text/);
  });
  it('stop the lint when a pattern is wrong', () => {
    stops({ ...product, pattern: 'OldShopp' }, /product: the pattern does not refuse its example, in comments/);
    stops({ ...product, pattern: 'Shop' }, /the pattern refuses what it must accept/);
    stops({ ...product, pattern: '(' }, /Invalid regular expression/);
    for (const pattern of ['x*', String.raw`\b`]) stops({ ...product, pattern }, /matches an empty text/);
  });
  it('read the examples as they read the code: after `//`, or between quotes', () => {
    stops({ ...product, pattern: '^OldShop', refuses: ['OldShop'] }, /does not refuse its example, in comments/);
    const text = { ...product, pattern: String.raw`(?<!\S)OldShop`, refuses: ['OldShop'] };
    lint({ forbiddenText: { product: text } });
    stops({ ...text, in: ['comments', 'strings'] }, /does not refuse its example, in strings/);
  });
  it('check the examples with what the entry allows', () => {
    const example = 'The folder `OldShop`.';
    stops({ ...product, accepts: [example] }, /must accept/);
    lint({ forbiddenText: { product: { ...product, accepts: [example], allowInBackticks: true } } });
    stops({ ...product, refuses: [example], allowInBackticks: true }, /does not refuse/);
  });
  it('stop the lint when a field is missing, unknown or wrong', () => {
    for (const field of ['pattern', 'in', 'message', 'refuses', 'accepts'])
      stops({ ...product, [field]: undefined }, new RegExp(`'${field}' must be`));
    stops({ ...product, patern: 'x' }, /unknown field 'patern'/);
    stops({ ...product, in: ['names'] }, /'in' must be/);
    stops({ ...product, refuses: [] }, /'refuses' must be/);
    stops('OldShop', /write an object/);
  });
});
