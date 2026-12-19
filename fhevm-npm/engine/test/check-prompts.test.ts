import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

// check-prompts.mjs: each prompt file of a book's checks folder names a sub-rule of a live rule, and says whether a
// fresh subagent runs it, before the prompt itself.

const REPOSITORY = join(import.meta.dirname, '..', '..', '..');
const SCRIPT = join(REPOSITORY, '.claude', 'skills', 'reg', 'check-prompts.mjs');

type Run = { readonly status: number | null; readonly stdout: string; readonly stderr: string };

function run(root: string): Run {
  const result = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const RULE =
  '---\nid: AR-01\ntag: HOLD\n---\n\n## Rule\n\n**AR-01.1** One.\n\n**AR-01.2** Two.\n\n## Check\n\n**AR-01.3** Not a sub-rule.\n';
const RETIRED_RULE = '---\nid: AR-02\ntag: RETIRED\n---\n\n> No longer used.\n';
const PROMPT = '---\nfreshSubagent: true\n---\n\nReport each thing. Report "AR-01.2 holds" when you find nothing.\n';

/** A rules root with the book `a`: a rule with two sub-rules, a retired rule, and the given files of `a/checks`. */
function books(checks: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-prompts-'));
  const files: Record<string, string> = {
    'a/rules/entries/AR-01.md': RULE,
    'a/rules/entries/AR-02.md': RETIRED_RULE,
    ...Object.fromEntries(Object.entries(checks).map(([name, text]) => [`a/checks/${name}`, text])),
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

function withBooks(checks: Readonly<Record<string, string>>, check: (result: Run) => void): void {
  const root = books(checks);
  try {
    check(run(root));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('a prompt of a live sub-rule, with freshSubagent and a text, gives no finding; a .cel file is not read', () => {
  withBooks(
    {
      'AR-01.2.prompt.md': PROMPT,
      'AR-01.1.prompt.md': PROMPT.replace('true', 'false'),
      'AR-01.1.cel': 'not a prompt',
    },
    (result) => {
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.equal(result.stdout, '');
    },
  );
});

test('each broken prompt file is one finding, and the exit code is 1', () => {
  const cases: readonly (readonly [string, string, RegExp])[] = [
    ['AR-01.9.prompt.md', PROMPT, /^a\/checks\/AR-01\.9\.prompt\.md: names AR-01\.9, which AR-01 does not have$/m],
    ['AR-01.3.prompt.md', PROMPT, /^a\/checks\/AR-01\.3\.prompt\.md: names AR-01\.3, which AR-01 does not have$/m],
    ['AR-02.1.prompt.md', PROMPT, /^a\/checks\/AR-02\.1\.prompt\.md: names AR-02\.1, whose rule AR-02 is retired$/m],
    [
      'AR-07.1.prompt.md',
      PROMPT,
      /^a\/checks\/AR-07\.1\.prompt\.md: names AR-07\.1, whose rule AR-07 does not exist$/m,
    ],
    ['AR-01.prompt.md', PROMPT, /^a\/checks\/AR-01\.prompt\.md: the name is not <sub-rule ID>\.prompt\.md$/m],
    [
      'AR-01.1.prompt.md',
      PROMPT.replace('freshSubagent: true\n', ''),
      /^a\/checks\/AR-01\.1\.prompt\.md: the front matter has no freshSubagent: true or false$/m,
    ],
    [
      'AR-01.1.prompt.md',
      PROMPT.replace('true', 'yes'),
      /^a\/checks\/AR-01\.1\.prompt\.md: the front matter has no freshSubagent: true or false$/m,
    ],
    [
      'AR-01.1.prompt.md',
      '---\nfreshSubagent: true\n---\n\n',
      /^a\/checks\/AR-01\.1\.prompt\.md: holds no prompt after its front matter$/m,
    ],
  ];
  for (const [name, text, message] of cases) {
    withBooks({ [name]: text }, (result) => {
      assert.equal(result.status, 1, `${name}: ${result.stdout}${result.stderr}`);
      assert.match(result.stdout, message, name);
      assert.equal(result.stdout.trim().split('\n').length, 1, result.stdout);
    });
  }
});

test('a root with no prompt file is not decided, exit 2', () => {
  withBooks({ 'AR-01.1.cel': 'not a prompt' }, (result) => {
    assert.equal(result.status, 2);
    assert.match(result.stderr, /no prompt file/);
  });
});

test('the prompt files of this repository name live sub-rules', () => {
  const result = run(join(REPOSITORY, 'rules'));
  assert.equal(result.status, 0, result.stdout + result.stderr);
});
