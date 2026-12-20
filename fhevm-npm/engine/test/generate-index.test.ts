import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

// The registry script, generate-index.mjs, on copies of real books and of a book in the newer entry form: a rule with
// `params` and no `title`, `check` or `evidence`, and a definition with no `aliases`. Each mutant names the error it
// must raise; the older form stays exactly as strict as before.

const REPOSITORY = join(import.meta.dirname, '..', '..', '..');
const SCRIPT = join(REPOSITORY, '.claude', 'skills', 'reg', 'generate-index.mjs');
const OLD_RULES = join(REPOSITORY, 'rules', 'fhevm-npm', 'rules');
const OLD_DEFINITIONS = join(REPOSITORY, 'rules', 'global', 'definitions');

type Run = { readonly status: number | null; readonly output: string };

/** Runs the script on one book folder, with `--check` or without. */
function generate(folder: string, check: boolean): Run {
  const result = spawnSync(process.execPath, [SCRIPT, ...(check ? ['--check'] : []), folder], { encoding: 'utf8' });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

/** A copy of a book in a folder of its own, removed by `cleanup`. */
function copyBook(source: string): { readonly folder: string; readonly cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-generate-index-'));
  const folder = join(root, 'book');
  cpSync(source, folder, { recursive: true });
  return { folder, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

/** A rules book in the newer form, prefix ZZ: two rules with `params`, ZZR-02 tagged GAP with an issue. */
function newFormRules(): { readonly folder: string; readonly cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-generate-index-'));
  const folder = join(root, 'book');
  mkdirSync(join(folder, 'entries'), { recursive: true });
  writeFileSync(
    join(folder, 'README.md'),
    '---\nkind: rules\nprefix: ZZ\ngroups:\n  Fixture: The rules of the fixture.\n---\n\n# ZZ rules\n\n' +
      '<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->\n<!-- END GENERATED INDEX -->\n',
  );
  const entry = (id: string, tag: string, issues: string): string =>
    `---\nid: ${id}\ntag: ${tag}\ngroup: Fixture\nshort: A rule of the fixture.\nparams:\n` +
    `  - 'root (dir, default .): The root.'\n${issues}---\n\n## Rule\n\n**${id}.1** A sub-rule.\n`;
  writeFileSync(join(folder, 'entries', 'ZZR-01.md'), entry('ZZR-01', 'HOLD', ''));
  writeFileSync(join(folder, 'entries', 'ZZR-02.md'), entry('ZZR-02', 'GAP', 'issues:\n  - ZZI-01\n'));
  return { folder, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

/** The first entry file of a book whose text matches `pattern`. */
function entryMatching(folder: string, pattern: RegExp): string {
  const name = readdirSync(join(folder, 'entries')).find((file: string) =>
    pattern.test(readFileSync(join(folder, 'entries', file), 'utf8')),
  );
  assert.ok(name !== undefined, `no entry of ${folder} matches ${String(pattern)}`);
  return join(folder, 'entries', name);
}

/** Rewrites one entry file. */
function edit(file: string, change: (text: string) => string): void {
  writeFileSync(file, change(readFileSync(file, 'utf8')));
}

test('the real books as copied pass, so each mutant below fails on its own change', () => {
  for (const source of [OLD_RULES, OLD_DEFINITIONS]) {
    const book = copyBook(source);
    try {
      assert.equal(generate(book.folder, true).status, 0, source);
    } finally {
      book.cleanup();
    }
  }
});

for (const mutant of [
  { field: 'title', pattern: /^title: .*\n/m, error: /the field "title" is required when params absent/ },
  { field: 'check', pattern: /^check: .*\n/m, error: /the field "check" is required when params absent/ },
]) {
  test(`an older rule without ${mutant.field} still fails`, () => {
    const book = copyBook(OLD_RULES);
    try {
      edit(entryMatching(book.folder, /^check: script$/m), (text: string) => text.replace(mutant.pattern, ''));
      const run = generate(book.folder, true);
      assert.notEqual(run.status, 0);
      assert.match(run.output, mutant.error);
    } finally {
      book.cleanup();
    }
  });
}

test('an older rule that is not HOLD still needs its evidence', () => {
  const book = copyBook(OLD_RULES);
  try {
    edit(entryMatching(book.folder, /^tag: GAP$/m), (text: string) => text.replace(/^evidence:\n(?: {2}- .*\n)+/m, ''));
    const run = generate(book.folder, true);
    assert.notEqual(run.status, 0);
    assert.match(run.output, /the field "evidence" is required when tag is not HOLD and params absent/);
  } finally {
    book.cleanup();
  }
});

test('a rule in the newer form passes with params and no title, check or evidence', () => {
  const book = newFormRules();
  try {
    assert.equal(generate(book.folder, false).status, 0);
    assert.equal(generate(book.folder, true).status, 0);

    const index = readFileSync(join(book.folder, 'README.md'), 'utf8');
    assert.match(index, /^\| ID +\| Short rule +\| Old number +\| Issues +\|$/m, 'no Rule and no Check column');
    const page = readFileSync(join(book.folder, 'groups', 'fixture.md'), 'utf8');
    assert.match(page, /^## ZZR-01 `\[HOLD\]`$/m, 'a heading without a title');
  } finally {
    book.cleanup();
  }
});

test('a rule without params needs title and check', () => {
  const book = newFormRules();
  try {
    edit(join(book.folder, 'entries', 'ZZR-01.md'), (text: string) => text.replace(/^params:\n(?: {2}- .*\n)+/m, ''));
    const run = generate(book.folder, true);
    assert.notEqual(run.status, 0);
    assert.match(run.output, /ZZR-01\.md: the field "title" is required when params absent/);
    assert.match(run.output, /ZZR-01\.md: the field "check" is required when params absent/);
  } finally {
    book.cleanup();
  }
});

test('a definition without aliases passes; an older one keeps its "aliases: []" as written', () => {
  const book = copyBook(OLD_DEFINITIONS);
  try {
    const written = entryMatching(book.folder, /^aliases: \[\]$/m);
    const before = readFileSync(written, 'utf8');
    assert.equal(generate(book.folder, false).status, 0);
    assert.equal(readFileSync(written, 'utf8'), before, 'the generator keeps "aliases: []"');

    edit(written, (text: string) => text.replace(/^aliases: \[\]\n/m, ''));
    assert.equal(generate(book.folder, true).status, 0, 'no aliases at all');
  } finally {
    book.cleanup();
  }
});

/** The ZZ book with ZZR-03 retired, its short `short` and its text `> short`. */
function withRetired(short: string): { readonly folder: string; readonly cleanup: () => void } {
  const book = newFormRules();
  writeFileSync(
    join(book.folder, 'entries', 'ZZR-03.md'),
    `---\nid: ZZR-03\ntag: RETIRED\ngroup: Fixture\nshort: ${short}\nparams: []\n---\n\n> ${short}\n`,
  );
  return book;
}

for (const short of ['Replaced by ZZR-01.', 'Replaced by VERSR-04.', 'Merged into ZZR-01.', 'No longer used.']) {
  test(`a retired entry passes with the short "${short}"`, () => {
    const book = withRetired(short);
    try {
      const run = generate(book.folder, false);
      assert.equal(run.status, 0, run.output);
    } finally {
      book.cleanup();
    }
  });
}

for (const mutant of [
  { short: 'Replaced by ZZR-03.', error: /ZZR-03\.md: a rule cannot be replaced by itself/ },
  { short: 'Replaced by ZZR-09.', error: /ZZR-03\.md: it is replaced by ZZR-09, which does not exist/ },
  { short: 'Replaced with ZZR-01.', error: /must be "Merged into <ID>\.", "Replaced by <ID>\." or "No longer used\."/ },
  {
    short: 'Replaced by a newer rule.',
    error: /must be "Merged into <ID>\.", "Replaced by <ID>\." or "No longer used\."/,
  },
]) {
  test(`a retired entry fails with the short "${mutant.short}"`, () => {
    const book = withRetired(mutant.short);
    try {
      const run = generate(book.folder, false);
      assert.notEqual(run.status, 0);
      assert.match(run.output, mutant.error);
    } finally {
      book.cleanup();
    }
  });
}

test('a retired entry replaced by a retired one fails', () => {
  const book = withRetired('Replaced by ZZR-02.');
  try {
    edit(
      join(book.folder, 'entries', 'ZZR-02.md'),
      () =>
        '---\nid: ZZR-02\ntag: RETIRED\ngroup: Fixture\nshort: No longer used.\nparams: []\n---\n\n> No longer used.\n',
    );
    const run = generate(book.folder, false);
    assert.notEqual(run.status, 0);
    assert.match(run.output, /ZZR-03\.md: it is replaced by ZZR-02, which is retired too/);
  } finally {
    book.cleanup();
  }
});

test('a retired entry whose text is not its short fails', () => {
  const book = withRetired('Replaced by ZZR-01.');
  try {
    edit(join(book.folder, 'entries', 'ZZR-03.md'), (text: string) => text.replace('> Replaced by ZZR-01.', '> Gone.'));
    const run = generate(book.folder, false);
    assert.notEqual(run.status, 0);
    assert.match(run.output, /the text of a retired rule is the line "> Replaced by ZZR-01\." and nothing else/);
  } finally {
    book.cleanup();
  }
});

/** An issues registry with 3 entries (ZZI-01 OPEN, ZZI-02 RETIRED, ZZI-03 OPEN) inside a git repo. */
function issuesBookInGit(): { readonly folder: string; readonly cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-issues-prune-'));
  const folder = join(root, 'issues');
  mkdirSync(join(folder, 'entries'), { recursive: true });
  writeFileSync(
    join(folder, 'README.md'),
    '---\nkind: issues\nprefix: ZZ\ngroups:\n  Code: Issues in code.\n---\n\n# ZZ issues\n\n' +
      '<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->\n<!-- END GENERATED INDEX -->\n',
  );
  writeFileSync(
    join(folder, 'entries', 'ZZI-01.md'),
    '---\nid: ZZI-01\ntag: TODO\ngroup: Code\nseverity: high\ntitle: First issue\nshort: First open issue.\n---\n\nBody 1.\n',
  );
  writeFileSync(
    join(folder, 'entries', 'ZZI-02.md'),
    '---\nid: ZZI-02\ntag: RETIRED\ngroup: Code\ntitle: Old issue\nshort: No longer used.\n---\n\n> No longer used.\n',
  );
  writeFileSync(
    join(folder, 'entries', 'ZZI-03.md'),
    '---\nid: ZZI-03\ntag: TODO\ngroup: Code\nseverity: low\ntitle: Third issue\nshort: Third open issue.\n---\n\nBody 3.\n',
  );
  assert.equal(generate(folder, false).status, 0);
  execFileSync('git', ['init', '--quiet', root]);
  execFileSync('git', ['-C', root, 'config', 'user.email', 'test@example.com']);
  execFileSync('git', ['-C', root, 'config', 'user.name', 'Test']);
  execFileSync('git', ['-C', root, 'add', '.']);
  execFileSync('git', ['-C', root, 'commit', '--quiet', '-m', 'init']);
  return { folder, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

function runScript(args: readonly string[]): Run {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

test('--prune-retired deletes retired issues, records next-id, and passes --check and --base', () => {
  const book = issuesBookInGit();
  try {
    const prune = runScript(['--prune-retired', book.folder]);
    assert.equal(prune.status, 0, prune.output);
    assert.ok(!existsSync(join(book.folder, 'entries', 'ZZI-02.md')));
    assert.ok(existsSync(join(book.folder, 'entries', 'ZZI-01.md')));
    assert.ok(existsSync(join(book.folder, 'entries', 'ZZI-03.md')));
    assert.match(readFileSync(join(book.folder, 'README.md'), 'utf8'), /^next-id: 4$/m);

    assert.equal(runScript(['--check', book.folder]).status, 0);
    assert.equal(runScript(['--check', '--base', 'HEAD', book.folder]).status, 0);
  } finally {
    book.cleanup();
  }
});

test('--prune-retired is refused on rules registries', () => {
  const book = newFormRules();
  try {
    const run = runScript(['--prune-retired', book.folder]);
    assert.equal(run.status, 2);
    assert.match(run.output, /allowDeleteRetired/);
  } finally {
    book.cleanup();
  }
});

test('next-id forbids reusing deleted retired IDs, decreasing next-id, or deleting open issues', () => {
  const book = issuesBookInGit();
  try {
    assert.equal(runScript(['--prune-retired', book.folder]).status, 0);
    execFileSync('git', ['-C', book.folder, 'add', '.']);
    execFileSync('git', ['-C', book.folder, 'commit', '--quiet', '-m', 'prune']);

    // Reusing deleted ZZI-02 is rejected against HEAD's next-id: 4.
    writeFileSync(
      join(book.folder, 'entries', 'ZZI-02.md'),
      '---\nid: ZZI-02\ntag: TODO\ngroup: Code\nseverity: medium\ntitle: Reused\nshort: Reused retired ID.\n---\n\nBody.\n',
    );
    const reuse = runScript(['--check', '--base', 'HEAD', book.folder]);
    assert.equal(reuse.status, 1);
    assert.match(reuse.output, /reuses a retired ID/);
    rmSync(join(book.folder, 'entries', 'ZZI-02.md'));

    // Adding ZZI-04 without raising next-id fails; raising next-id to 5 passes.
    writeFileSync(
      join(book.folder, 'entries', 'ZZI-04.md'),
      '---\nid: ZZI-04\ntag: TODO\ngroup: Code\nseverity: medium\ntitle: Fourth\nshort: Fourth open issue.\n---\n\nBody.\n',
    );
    const exceeds = runScript(['--check', book.folder]);
    assert.equal(exceeds.status, 1);
    assert.match(exceeds.output, /exceeds next-id/);

    edit(join(book.folder, 'README.md'), (t) => t.replace('next-id: 4', 'next-id: 5'));
    assert.equal(runScript([book.folder]).status, 0);
    assert.equal(runScript(['--check', '--base', 'HEAD', book.folder]).status, 0);

    // Deleting an OPEN issue is still rejected even when next-id is present.
    rmSync(join(book.folder, 'entries', 'ZZI-01.md'));
    const delOpen = runScript(['--check', '--base', 'HEAD', book.folder]);
    assert.equal(delOpen.status, 1);
    assert.match(delOpen.output, /ZZI-01\.md is missing/);
  } finally {
    book.cleanup();
  }
});

test('issues require a valid severity on live entries and forbid it on RETIRED entries', () => {
  const book = issuesBookInGit();
  try {
    edit(join(book.folder, 'entries', 'ZZI-01.md'), (t) => t.replace('severity: high\n', ''));
    const missing = runScript(['--check', book.folder]);
    assert.equal(missing.status, 1);
    assert.match(missing.output, /severity/);

    edit(join(book.folder, 'entries', 'ZZI-01.md'), (t) => t.replace('group: Code\n', 'group: Code\nseverity: high\n'));
    edit(join(book.folder, 'entries', 'ZZI-02.md'), (t) => t.replace('group: Code\n', 'group: Code\nseverity: low\n'));
    const onRetired = runScript(['--check', book.folder]);
    assert.equal(onRetired.status, 1);
    assert.match(onRetired.output, /severity/);
  } finally {
    book.cleanup();
  }
});

test('reg-facts kind validates certainty, date, maxWords, and maxLines', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-facts-'));
  try {
    const folder = join(root, 'facts');
    mkdirSync(join(folder, 'entries'), { recursive: true });
    writeFileSync(
      join(folder, 'README.md'),
      '---\nkind: facts\nprefix: ZZ\ngroups:\n  History: Recorded historical facts.\n---\n\n# ZZ facts\n\n' +
        '<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->\n<!-- END GENERATED INDEX -->\n',
    );
    writeFileSync(
      join(folder, 'entries', 'ZZF-01.md'),
      '---\nid: ZZF-01\ntag: CURRENT\ngroup: History\ntitle: Contract upgrade history\nshort: Records observed contract upgrades.\ncertainty: verifiable\nsource: On-chain bisection\ndata: reference/history.json\nverify: npm view @acme/app@2.1.0 version\nexpect: 2.1.0\nverified: \'2026-12-20\'\n---\n\nObserved data.\n',
    );
    writeFileSync(
      join(folder, 'entries', 'ZZF-02.md'),
      '---\nid: ZZF-02\ntag: RETIRED\ngroup: History\ntitle: Old fact\nshort: No longer used.\ncertainty: certain\nsource: Old decision\nverified: \'2026-01-01\'\n---\n\n> No longer used.\n',
    );
    const ok = runScript([folder]);
    assert.equal(ok.status, 0, ok.output);
    assert.equal(runScript(['--check', folder]).status, 0);

    // Invalid calendar date fails.
    edit(join(folder, 'entries', 'ZZF-01.md'), (t) => t.replace('2026-12-20', '2026-02-30'));
    const badDate = runScript(['--check', folder]);
    assert.equal(badDate.status, 1);
    assert.match(badDate.output, /valid YYYY-MM-DD date/);
    edit(join(folder, 'entries', 'ZZF-01.md'), (t) => t.replace('2026-02-30', '2026-12-20'));

    // Exceeding maxWords (30) on short fails.
    const thirtyOneWords = `${Array.from({ length: 31 }, (_, i) => `word${i}`).join(' ')}.`;
    edit(join(folder, 'entries', 'ZZF-01.md'), (t) => t.replace('Records observed contract upgrades.', thirtyOneWords));
    const tooManyWords = runScript(['--check', folder]);
    assert.equal(tooManyWords.status, 1);
    assert.match(tooManyWords.output, /above the maximum of 30/);
    edit(join(folder, 'entries', 'ZZF-01.md'), (t) => t.replace(thirtyOneWords, 'Records observed contract upgrades.'));

    // Exceeding maxLines (20) on body fails.
    const twentyOneLines = Array.from({ length: 21 }, (_, i) => `Line ${i}`).join('\n');
    edit(join(folder, 'entries', 'ZZF-01.md'), (t) => t.replace('Observed data.', twentyOneLines));
    const tooManyLines = runScript(['--check', folder]);
    assert.equal(tooManyLines.status, 1);
    assert.match(tooManyLines.output, /above the maximum of 20/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
