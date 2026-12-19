import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  JSON_RULE_BOOKS,
  isJsonBookRuleId,
  joinWithAnd,
  jsonBooksExamples,
  jsonBooksPhrase,
} from '../base/json-rule-books.ts';
import { checkRuleReply } from '../commands/check-rule.ts';

const CLI = fileURLToPath(new URL('../fhevm-npm.ts', import.meta.url));
const SOURCE_WORKSPACE = fileURLToPath(new URL('../../../', import.meta.url));

// The one list of the books that check --rule --json covers: moving a book onto --json adds one line there, and one
// here.
test('the books that --json covers, in this order', () => {
  assert.deepEqual(
    JSON_RULE_BOOKS.map((book) => book.prefix),
    [
      'TOPO',
      'VEND',
      'VERS',
      'DIST',
      'PKGF',
      'LOCK',
      'GENE',
      'LIVE',
      'DEPL',
      'PAYL',
      'CONS',
      'TOOL',
      'DEPS',
      'PUBAPI',
      'DOCS',
    ],
  );
});

test('a rule ID of a covered book is one with the rule form; a sub-rule ID or another book is not', () => {
  for (const id of JSON_RULE_BOOKS.map((book) => `${book.prefix}R-01`)) assert.equal(isJsonBookRuleId(id), true, id);
  for (const id of ['TOPOR-01.2', 'TOPOR-1', 'R-01', 'NR-07', 'QAR-01', 'TOPOD-01', 'TOPOH-01', 'XTOPOR-01'])
    assert.equal(isJsonBookRuleId(id), false, id);
});

test('joinWithAnd names one, two or more items as a sentence does', () => {
  assert.equal(joinWithAnd([], 'and'), '');
  assert.equal(joinWithAnd(['a'], 'and'), 'a');
  assert.equal(joinWithAnd(['a', 'b'], 'or'), 'a or b');
  assert.equal(joinWithAnd(['a', 'b', 'c'], 'and'), 'a, b and c');
});

test('the phrase names every book, and the examples one rule of each', () => {
  assert.equal(
    jsonBooksPhrase(),
    joinWithAnd(
      JSON_RULE_BOOKS.map((book) => book.name),
      'and',
    ),
  );
  assert.equal(
    jsonBooksExamples(),
    joinWithAnd(
      JSON_RULE_BOOKS.map((book) => `${book.prefix}R-01`),
      'or',
    ),
  );
});

test('the "stop" reply and the --json help take their list of books from the one list', async () => {
  const outcome = await checkRuleReply({ workspaceRoot: SOURCE_WORKSPACE, ruleId: 'R-01' });
  assert.ok('reply' in outcome);
  assert.equal(
    outcome.reply.items[0]?.text,
    `--json covers the rules of the ${jsonBooksPhrase()} books only, such as ${jsonBooksExamples()}; ` +
      "'R-01' is not one of them",
  );

  const help = spawnSync(process.execPath, [CLI, 'check', '--help'], { encoding: 'utf8' }).stdout.replace(/\s+/g, ' ');
  assert.ok(help.includes(`${jsonBooksPhrase()} rules only for now`), help);
});
