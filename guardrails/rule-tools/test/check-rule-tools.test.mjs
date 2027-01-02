// Run: node --test 'guardrails/rule-tools/test/*.test.mjs'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../check-rule-tools.mjs', import.meta.url));
const folders = [];
after(() => {
  for (const folder of folders) rmSync(folder, { recursive: true });
});

const PAGE = `# Rule tools

## Tools

| Rank | Method | Tool here | Run by | Example |
| --- | --- | --- | --- | --- |
| 2 | Design | The types | \`make lint\` | [\`a.ts\`](src/a.ts) |
| 3 | Generation | none | | |
| 4 | Compiler, linter, formatter | ESLint | \`make lint\`, in CI | x |
| 5 | Test | \`node --test\` | \`make test\` | x |
| 6 | Custom check | none: too small | | |
| 7 | Refusal | none | | |
| 8 | Conditional refusal | none | | |
| 9 | Confirmation | none | | |
| 10 | Review | none | | |
| 11a | One line in \`AGENTS.md\` | [\`AGENTS.md\`](AGENTS.md) | The agent | x |
| 11b | A small skill | none | | |
| 11c | A rule file for certain paths | none | | |

## How to add one

Run \`npm run lint\`.

## What the server requires

None.

## Limits and traps

LIMITS

## Words

None.
`;

/** Runs the script on a repository whose page was changed. `limits` replaces the text of one section. */
function run({ limits = 'None.', change = (page) => page, files = {}, args = [] } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'rule-tools-'));
  folders.push(root);
  const contents = {
    'RULE-TOOLS.md': change(PAGE.replace('LIMITS', () => limits)),
    'AGENTS.md': 'Before you add a rule, read RULE-TOOLS.md.\n',
    Makefile: 'lint:\n\techo lint\ntest: lint\n\techo test\n',
    'package.json': '{ "scripts": { "lint": "echo" } }',
    'src/a.ts': '',
    ...files,
  };
  for (const [path, text] of Object.entries(contents)) {
    if (text === undefined) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, root, ...args], { encoding: 'utf8' });
  return { status, stdout, errors: stderr.trim().split('\n').filter(Boolean) };
}

function passes(options) {
  const { status, errors } = run(options);
  assert.deepEqual(errors, []);
  assert.equal(status, 0);
}
function fails(options, ...patterns) {
  const { status, errors } = run(options);
  assert.equal(status, 1);
  assert.equal(errors.length, patterns.length, errors.join('\n'));
  for (const [index, pattern] of patterns.entries()) assert.match(errors[index] ?? '', pattern);
}
const replace = (from, to) => ({ change: (page) => page.replace(from, () => to) });

describe('the page', () => {
  it('passes when its form is right', () => passes());
  it('must exist, as a file', () => {
    fails({ files: { 'RULE-TOOLS.md': undefined } }, /is not a file/);
    fails({ files: { 'RULE-TOOLS.md': undefined, 'RULE-TOOLS.md/a': '' } }, /is not a file/);
  });
  it('has its sections, in order, with a text', () => {
    fails(replace('## What the server requires\n\nNone.\n\n', ''), /"## What the server requires" is missing/);
    fails(replace('## Words\n\nNone.', '## Words\n\n### More'), /"Words" is empty/);
    fails(replace('## Words', '## Notes\n\nx\n\n## Words'), /unknown section "Notes"/);
    fails(replace('## Words', '## Words\n\nx\n\n## Words'), /appears twice/, /appears twice/);
    fails(
      {
        change: (page) =>
          page
            .replace('## Words', '## X')
            .replace('## Limits and traps', '## Words')
            .replace('## X', '## Limits and traps'),
      },
      /out of order/,
    );
    passes(replace('## Words', '## Words ##'));
  });
  it('shows everything that it holds', () => {
    fails({ limits: 'Run:\n\n```sh\nmake lint\n' }, /is never closed/, /"## Words" is missing/);
    passes({ limits: '````md\n```\n````\n\nx' });
    passes({ limits: 'None. <!-- [x](gone.md) `make gone` -->' });
    passes({ limits: 'The marker `<!--` opens a comment.' });
  });
});

describe('the table', () => {
  it('has one row for each rank', () => {
    fails(replace(/\| 5 \| Test.*\n/, ''), /no row for rank 5/);
    fails(replace(/\| 5 \| Test.*\n/, '<!--\n| 5 | Test | a | b | c |\n-->\n'), /no row for rank 5/);
    fails(replace('| 6 |', '| 5 |'), /rank 5 appears twice|rank 5 is/, /rank 5 is "Test"/, /no row for rank 6/);
    fails(replace('| 11a |', '| 11 |'), /no row for rank 11a/, /rank 11 does not belong/);
  });
  it('names a tool and what runs it, or says none', () => {
    for (const empty of ['', 'TODO', '?', '-', 'TBD later'])
      fails(replace('| Generation | none |', `| Generation | ${empty} |`), /rank 3 names no tool/);
    fails(replace('| `node --test` | `make test` |', '| Vitest | |'), /rank 5 does not say what runs/);
  });
  it('has its columns and its methods in their place', () => {
    fails(replace('| Tool here | Run by |', '| Run by | Tool here |'), /needs a table with the columns/);
    fails(replace('| 2 | Design |', '| 2 | Test |'), /rank 2 is "Design", not "Test"/);
    fails(replace('| ESLint |', '| `a|b` |'), /rank 4 has 6 cells/);
    passes(replace('| ESLint |', '| `a \\| b` |'));
  });
});

describe('the links', () => {
  it('lead to a file of the repository', () => {
    fails({ limits: '[x](gone.md)' }, /gone\.md does not exist/);
    fails({ limits: '[x][ref]\n\n[ref]: gone.md' }, /gone\.md does not exist/);
    fails({ limits: '[x](../outside.md) [y](/etc/hosts)' }, /leaves the repository/, /leaves the repository/);
    fails({ limits: '[x](SRC/a.ts)' }, /SRC\/a\.ts does not exist/);
  });
  it('lead to a title that exists', () => {
    const files = {
      'docs/a.md': '# One `two`, three\n## Same\n## Same\n<a id="here"></a>\n```sh\n# Not a title\n```\n',
    };
    passes({
      limits:
        '[a](docs/a.md#one-two-three) [b](docs/a.md#same-1) [c](docs/a.md#here) [d](#how-to-add-one) [e](src/a.ts#L1)',
      files,
    });
    fails({ limits: '[a](docs/a.md#gone)', files }, /no title for the anchor #gone/);
    fails({ limits: '[a](docs/a.md#not-a-title)', files }, /#not-a-title/);
    fails({ limits: '[a](docs/a.md#same-2)', files }, /#same-2/);
    fails({ limits: '[a](#gone)' }, /RULE-TOOLS\.md has no title/);
  });
  it('can have a space, a title or an anchor, and can be an example in code', () =>
    passes({
      limits:
        '[a](<docs/my file.md>) [b](docs/my%20file.md) [c](src/a.ts "T") [d](src/a.ts#x) `[e](gone.md)` [f](https://a.b) [g](a(1).md)',
      files: { 'docs/my file.md': '', 'a(1).md': '' },
    }));
});

describe('the commands', () => {
  it('exist', () => {
    fails({ limits: '`make gone`' }, /target "gone"/);
    fails({ limits: '`npm run gone`' }, /script "gone"/);
    fails({ limits: '```sh\nmake gone # why\nnpm run gone\n```\n\nx' }, /target "gone"/, /script "gone"/);
    fails({ limits: '`make FOO`', files: { Makefile: 'FOO ::= x\nlint test:\n\techo\n' } }, /target "FOO"/);
  });
  it('can have options', () =>
    passes({
      limits:
        '`make -C sub deep`, `make lint -j 4 A=1`, `npm run -w pkg lint`, `npm run --workspace=pkg lint -- --fix`',
      files: { 'sub/Makefile': 'deep:\n\techo\n' },
    }));
  it('do not come from an ignored folder', () => {
    const files = { 'test/fixtures/a/package.json': '{ "scripts": { "only-there": "echo" } }' };
    const limits = '`npm run only-there`';
    passes({ limits, files });
    for (const folder of ['fixtures', 'test/fixtures', './test/fixtures/'])
      fails({ limits, files, args: ['--ignore', folder] }, /script "only-there"/);
    passes({ limits, files, args: ['--ignore', 'other/fixtures'] });
  });
  it('can come from an included file or a pattern', () => {
    const files = { Makefile: 'include mk/x.mk\nlint test:\n\techo\n%-all:\n\techo\n', 'mk/x.mk': 'deep:\n\techo\n' };
    passes({ limits: '`make deep`, `make build-all`', files });
    fails({ limits: '`make gone`', files }, /target "gone"/);
  });
  it('are counted when nothing can verify them', () => {
    const files = { Makefile: 'include $(X)\nlint test:\n\techo\n' };
    assert.match(run({ limits: '`make gone`, `forge lint`', files }).stdout, /Not verified: 3 command/);
  });
});

describe('the rest', () => {
  it('reports a placeholder, and no other text between angles', () => {
    fails({ limits: 'Use <the name> here.' }, /placeholder <the name>/);
    passes({ limits: '<details>x</details> Node < 24 and > 20. `<name>` <https://a.b> <br>' });
  });
  it('proposes a link for a path that exists and has none, and for nothing else', () => {
    const { stdout } = run({
      files: { 'docs/b.md': '' },
      limits: '`docs/b.md`, `src/a.ts`, `release/1.x`, `house/no-null`, `AGENTS.md`',
    });
    assert.deepEqual(stdout.match(/^- .*/gm), [
      '- Line 30: `docs/b.md` is a path. Make it a link, so that it is verified.',
    ]);
  });
  it('must be known by the file that agents load', () => {
    const noLink = replace('[`AGENTS.md`](AGENTS.md)', 'The file of the agents');
    fails({ ...noLink, files: { 'AGENTS.md': undefined } }, /AGENTS\.md does not exist/);
    fails({ files: { 'AGENTS.md': 'x' } }, /AGENTS\.md does not name/);
    fails({ files: { 'CLAUDE.md': 'Notes.' } }, /CLAUDE\.md does not import/);
    passes({ files: { 'CLAUDE.md': '@AGENTS.md\n' } });
    passes({ ...noLink, files: { 'AGENTS.md': undefined, 'CLAUDE.md': 'Read RULE-TOOLS.md.' } });
  });
  it('is called with one folder at most', () => {
    for (const args of [['a', 'b'], ['gone'], ['--help']])
      assert.equal(spawnSync(process.execPath, [SCRIPT, ...args]).status, 2);
  });
});
