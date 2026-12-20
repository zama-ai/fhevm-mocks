import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { regFixingHowtos, regHasBook, regKinds, regList, regLookup, regSections, regSubRules } from '../base/reg.ts';

const CLI = fileURLToPath(new URL('../fhevm-npm.ts', import.meta.url));

const DEFINITION_TEXT =
  'The repository root is the top folder of the git repository that holds the TOPOD-01 workspace root.\n' +
  'It is the workspace root, or a folder above it.';

const TOPOD_02 = `---
id: TOPOD-02
tag: STABLE
group: Workspace
name: Repository root
short: 'The top folder of the git repository that holds the workspace root.'
---

## Definition

${DEFINITION_TEXT}

## Test

\`git -C <workspace root> rev-parse --show-toplevel\` prints it.
`;

type Fixture = {
  readonly rulesRoot: string;
  readonly kindsRoot: string;
};

type FixtureFile = {
  readonly path: string;
  readonly text: string;
};

function writeFile(root: string, file: FixtureFile): void {
  const path = join(root, file.path);
  mkdirSync(dirname(path), {
    recursive: true,
  });
  writeFileSync(path, file.text);
}

function readme(kind: string, prefix: string): string {
  return `---\nkind: ${kind}\nprefix: ${prefix}\n---\n\n# Book\n`;
}

/**
 * Two kinds, three books: topology definitions (TOPO, D), topology rules (TOPO, R), and the global rules
 * (empty prefix, R), so `R-07` and `TOPOR-01` must not be mixed up.
 */
function fixture(): Fixture {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-reg-'));
  const rulesRoot = join(root, 'rules');
  const kindsRoot = join(root, 'skills');

  const files: readonly FixtureFile[] = [
    {
      path: 'reg-definitions/KIND.json',
      text: '{ "letter": "D" }\n',
    },
    {
      path: 'reg-rules/KIND.json',
      text: '{ "letter": "R" }\n',
    },
    {
      path: 'reg-howtos/KIND.json',
      text: '{ "letter": "H" }\n',
    },
  ];
  for (const file of files) writeFile(kindsRoot, file);

  const books: readonly FixtureFile[] = [
    {
      path: 'topology/definitions/README.md',
      text: readme('definitions', 'TOPO'),
    },
    {
      path: 'topology/definitions/entries/TOPOD-02.md',
      text: TOPOD_02,
    },
    {
      path: 'topology/rules/README.md',
      text: readme('rules', 'TOPO'),
    },
    {
      path: 'topology/rules/entries/TOPOR-01.md',
      text: '---\nid: TOPOR-01\n---\n\n## Rule\n\nOne rule.\n\n```md\n## Check\n```\n\n## Check\n\nThe check.\n',
    },
    {
      path: 'global/rules/README.md',
      text: readme('rules', "''"),
    },
    {
      path: 'topology/rules/entries/TOPOR-03.md',
      text:
        '---\nid: TOPOR-03\n---\n\n## Rule\n\nTerms: TOPOD-02 repository root.\n\n' +
        '**TOPOR-03.1** The first sub-rule,\non two lines.\n\n**TOPOR-03.2** The second.\n\n' +
        '## Check\n\n**TOPOR-03.3** Not a sub-rule: it is under Check.\n',
    },
    {
      path: 'topology/rules/entries/TOPOR-10.md',
      text: '---\nid: TOPOR-10\n---\n',
    },
    {
      path: 'topology/rules/entries/TOPOR-02.md',
      text: '---\nid: TOPOR-02\n---\n',
    },
    {
      path: 'topology/rules/entries/notes.md',
      text: 'Not an entry.\n',
    },
    {
      path: 'topology/howtos/README.md',
      text: readme('howtos', 'TOPO'),
    },
    {
      path: 'topology/howtos/entries/TOPOH-01.md',
      text: '---\nid: TOPOH-01\nfixes:\n  - TOPOR-03.1\n---\n\n1. Run `./fhevm-npm-cli sync`.\n',
    },
    {
      path: 'global/rules/entries/R-07.md',
      text: '---\nid: R-07\n---\n\n## Rule\n\nA global rule.\n',
    },
  ];
  for (const book of books) writeFile(rulesRoot, book);

  return {
    rulesRoot,
    kindsRoot,
  };
}

test('reg prints the text of one section, without its heading', () => {
  const books = fixture();

  assert.deepEqual(
    regLookup({
      ...books,
      id: 'TOPOD-02',
      section: 'definition',
    }),
    {
      found: true,
      text: DEFINITION_TEXT,
    },
  );
});

test('reg matches the section name in any case', () => {
  const books = fixture();

  assert.deepEqual(
    regLookup({
      ...books,
      id: 'TOPOD-02',
      section: 'Definition',
    }),
    {
      found: true,
      text: DEFINITION_TEXT,
    },
  );
});

test('reg without a section prints the whole entry', () => {
  const books = fixture();

  assert.deepEqual(
    regLookup({
      ...books,
      id: 'TOPOD-02',
    }),
    {
      found: true,
      text: TOPOD_02.trimEnd(),
    },
  );
});

test('reg ends a section at the next heading, and skips a heading inside a code block', () => {
  const books = fixture();

  assert.deepEqual(
    regLookup({
      ...books,
      id: 'TOPOR-01',
      section: 'rule',
    }),
    {
      found: true,
      text: 'One rule.\n\n```md\n## Check\n```',
    },
  );
  assert.deepEqual(
    regLookup({
      ...books,
      id: 'TOPOR-01',
      section: 'check',
    }),
    {
      found: true,
      text: 'The check.',
    },
  );
});

test('reg finds an ID in a book with an empty prefix, and never in another book', () => {
  const books = fixture();

  assert.deepEqual(
    regLookup({
      ...books,
      id: 'R-07',
      section: 'rule',
    }),
    {
      found: true,
      text: 'A global rule.',
    },
  );

  const found: boolean = regLookup({
    ...books,
    id: 'TOPOR-07',
  }).found;
  assert.equal(found, false);
});

test('reg reports an unknown ID, an unknown section and a malformed ID as not found', () => {
  const books = fixture();

  for (const query of [
    {
      id: 'TOPOD-99',
    },
    {
      id: 'TOPOD-02',
      section: 'examples',
    },
    {
      id: 'not-an-id',
    },
    {
      id: 'XYZD-02',
    },
  ]) {
    const result = regLookup({
      ...books,
      ...query,
    });
    assert.equal(result.found, false, JSON.stringify(query));
  }
});

test('reg TOPOD-02 --section Definition prints the Definition text of the topology book', () => {
  const entry = fileURLToPath(new URL('../../rules/topology/definitions/entries/TOPOD-02.md', import.meta.url));
  const expected = readFileSync(entry, 'utf8').split('## Definition\n')[1]?.split('\n## ')[0]?.trim();

  const result = spawnSync(process.execPath, [CLI, 'reg', 'TOPOD-02', '--section', 'Definition'], {
    encoding: 'utf8',
  });

  assert.equal(result.stderr, '');
  assert.equal(result.status, 0);
  assert.equal(result.stdout, `${expected}\n`);
});

test('reg exits 1 on an unknown ID, with the reason on stderr only', () => {
  const result = spawnSync(process.execPath, [CLI, 'reg', 'TOPOD-99'], {
    encoding: 'utf8',
  });

  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '🛑 TOPOD-99 has no entry in fhevm-npm/rules/topology/definitions/entries.\n');
});

test('reg --list lists every ID of every book, in number order within a book', () => {
  const books = fixture();

  assert.deepEqual(regList(books).toSorted(), [
    'R-07',
    'TOPOD-02',
    'TOPOH-01',
    'TOPOR-01',
    'TOPOR-02',
    'TOPOR-03',
    'TOPOR-10',
  ]);

  const topologyRules: readonly string[] = regList(books).filter((id: string) => id.startsWith('TOPOR-'));
  assert.deepEqual(topologyRules, ['TOPOR-01', 'TOPOR-02', 'TOPOR-03', 'TOPOR-10']);
});

test('reg --list <head> lists only the IDs that start with <head>-', () => {
  const books = fixture();

  assert.deepEqual(
    regList({
      ...books,
      head: 'TOPOR',
    }),
    ['TOPOR-01', 'TOPOR-02', 'TOPOR-03', 'TOPOR-10'],
  );
  assert.deepEqual(
    regList({
      ...books,
      head: 'R',
    }),
    ['R-07'],
  );
  assert.deepEqual(
    regList({
      ...books,
      head: 'XYZD',
    }),
    [],
  );
});

test('reg --list <area prefix> lists the definitions, then the rules, then the how-tos of that area', () => {
  const books = fixture();

  assert.deepEqual(regList({ ...books, head: 'TOPO' }), [
    'TOPOD-02',
    'TOPOR-01',
    'TOPOR-02',
    'TOPOR-03',
    'TOPOR-10',
    'TOPOH-01',
  ]);
  assert.deepEqual(regList({ ...books, head: 'TOPOH' }), ['TOPOH-01']);
  assert.equal(regHasBook({ ...books, head: 'TOPO' }), true);
  assert.equal(regHasBook({ ...books, head: 'TOPOR' }), true);
  assert.equal(regHasBook({ ...books, head: 'XYZD' }), false);
  assert.equal(regHasBook({ ...books, head: 'TOP' }), false);
});

test('reg --list TOPO prints every topology definition and rule, and no issue', () => {
  const result = spawnSync(process.execPath, [CLI, 'reg', '--list', 'TOPO'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const ids = result.stdout.trim().split('\n');
  assert.equal(ids[0], 'TOPOD-01');
  assert.ok(ids.includes('TOPOR-01'), result.stdout);
  assert.ok(ids.indexOf('TOPOD-13') < ids.indexOf('TOPOR-01'), 'the definitions come first');
  assert.ok(!ids.some((id) => id.startsWith('TOPOI-')), 'issues are listed with --list TOPOI only');
});

test('reg --list with a head that names no book exits 1 and says so', () => {
  const result = spawnSync(process.execPath, [CLI, 'reg', '--list', 'NOPE'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /no book/);
});

test('reg --list prints every topology definition of the book, in order', () => {
  const result = spawnSync(process.execPath, [CLI, 'reg', '--list', 'TOPOD'], {
    encoding: 'utf8',
  });

  const entries = fileURLToPath(new URL('../../rules/topology/definitions/entries', import.meta.url));
  const expected: readonly string[] = readdirSync(entries)
    .filter((name: string) => /^TOPOD-\d{2}\.md$/.test(name))
    .map((name: string) => name.slice(0, -'.md'.length))
    .sort();
  assert.equal(result.stderr, '');
  assert.equal(result.status, 0);
  assert.equal(result.stdout, `${expected.join('\n')}\n`);
});

test('reg --exists answers with the exit code alone: 0 when the ID exists, 1 when not', () => {
  const run = (args: readonly string[]): { readonly status: number | null; readonly output: string } => {
    const result = spawnSync(process.execPath, [CLI, 'reg', ...args, '--exists'], {
      encoding: 'utf8',
    });
    return {
      status: result.status,
      output: `${result.stdout}${result.stderr}`,
    };
  };

  assert.deepEqual(run(['TOPOD-02']), {
    status: 0,
    output: '',
  });
  assert.deepEqual(run(['TOPOD-99']), {
    status: 1,
    output: '',
  });
  assert.deepEqual(run(['TOPOD-02', '--section', 'definition']), {
    status: 0,
    output: '',
  });
  assert.deepEqual(run(['TOPOD-02', '--section', 'examples']), {
    status: 1,
    output: '',
  });
});

test('reg --sections lists the ## headings of an entry, in lower case, and skips a heading in a code block', () => {
  const books = fixture();

  assert.deepEqual(
    regSections({
      ...books,
      id: 'TOPOD-02',
    }),
    {
      found: true,
      text: 'definition\ntest',
    },
  );
  assert.deepEqual(
    regSections({
      ...books,
      id: 'TOPOR-01',
    }),
    {
      found: true,
      text: 'rule\ncheck',
    },
  );

  const unknown: boolean = regSections({
    ...books,
    id: 'TOPOD-99',
  }).found;
  assert.equal(unknown, false);
});

test('reg TOPOD-02 --sections prints the section names of the topology entry', () => {
  const result = spawnSync(process.execPath, [CLI, 'reg', 'TOPOD-02', '--sections'], {
    encoding: 'utf8',
  });

  assert.equal(result.stderr, '');
  assert.equal(result.status, 0);
  assert.equal(result.stdout, 'definition\ntest\n');
});

test('reg <rule ID>.<n> prints the paragraph of that sub-rule in ## Rule, without its bold ID', () => {
  const books = fixture();

  assert.deepEqual(
    regLookup({
      ...books,
      id: 'TOPOR-03.1',
    }),
    {
      found: true,
      text: 'The first sub-rule,\non two lines.',
    },
  );
  assert.deepEqual(
    regLookup({
      ...books,
      id: 'TOPOR-03.2',
    }),
    {
      found: true,
      text: 'The second.',
    },
  );
});

test('reg finds no sub-rule outside ## Rule, none past the last, and none of a missing rule', () => {
  const books = fixture();

  for (const id of ['TOPOR-03.3', 'TOPOR-03.9', 'TOPOR-99.1', 'TOPOD-02.1']) {
    const result = regLookup({
      ...books,
      id,
    });
    assert.equal(result.found, false, id);
  }
});

test('reg refuses --section and --sections on a sub-rule ID, which take a rule ID', () => {
  const books = fixture();

  assert.throws(
    () =>
      regLookup({
        ...books,
        id: 'TOPOR-03.1',
        section: 'rule',
      }),
    /TOPOR-03\.1 is a sub-rule/,
  );
  assert.throws(
    () =>
      regSections({
        ...books,
        id: 'TOPOR-03.1',
      }),
    /TOPOR-03\.1 is a sub-rule/,
  );
});

test('reg TOPOR-01.4 --exists exits 0, and TOPOR-01.9 --exists exits 1', () => {
  const exists = (id: string): number | null =>
    spawnSync(process.execPath, [CLI, 'reg', id, '--exists'], {
      encoding: 'utf8',
    }).status;

  assert.equal(exists('TOPOR-01.4'), 0);
  assert.equal(exists('TOPOR-01.9'), 1);
});

test('reg TOPOR-01.4 prints the TOPOR-01.4 paragraph of the topology book, without its bold ID', () => {
  const entry = fileURLToPath(new URL('../../rules/topology/rules/entries/TOPOR-01.md', import.meta.url));
  const paragraph = readFileSync(entry, 'utf8')
    .split('\n\n')
    .find((block: string) => block.startsWith('**TOPOR-01.4**'));

  const result = spawnSync(process.execPath, [CLI, 'reg', 'TOPOR-01.4'], {
    encoding: 'utf8',
  });

  assert.notEqual(paragraph, undefined);
  assert.equal(result.stderr, '');
  assert.equal(result.status, 0);
  assert.equal(result.stdout, `${paragraph?.slice('**TOPOR-01.4** '.length)}\n`);
});

test('reg --list <rule ID> lists the sub-rule IDs of ## Rule, in their order, and none under ## Check', () => {
  const books = fixture();

  assert.deepEqual(
    regSubRules({
      ...books,
      id: 'TOPOR-03',
    }),
    {
      found: true,
      text: 'TOPOR-03.1\nTOPOR-03.2',
    },
  );
  assert.deepEqual(
    regSubRules({
      ...books,
      id: 'TOPOR-01',
    }),
    {
      found: true,
      text: '',
    },
  );

  const unknown: boolean = regSubRules({
    ...books,
    id: 'TOPOR-99',
  }).found;
  assert.equal(unknown, false);
});

test('reg --list TOPOR-01 prints TOPOR-01.1 to TOPOR-01.5, and an unknown rule exits 1', () => {
  const list = (head: string): ReturnType<typeof spawnSync> =>
    spawnSync(process.execPath, [CLI, 'reg', '--list', head], {
      encoding: 'utf8',
    });

  const known = list('TOPOR-01');
  assert.equal(known.stderr, '');
  assert.equal(known.status, 0);
  assert.equal(known.stdout, 'TOPOR-01.1\nTOPOR-01.2\nTOPOR-01.3\nTOPOR-01.4\nTOPOR-01.5\n');

  const unknown = list('TOPOR-99');
  assert.equal(unknown.status, 1);
  assert.equal(unknown.stdout, '');
});

test('reg <how-to ID> prints the how-to, its header and its steps', () => {
  const books = fixture();

  const result = regLookup({ ...books, id: 'TOPOH-01' });

  assert.ok(result.found, JSON.stringify(result));
  assert.match(result.text, /^fixes:\n {2}- TOPOR-03\.1$/m);
  assert.match(result.text, /^1\. Run `\.\/fhevm-npm-cli sync`\.$/m);
});

test('regFixingHowtos maps each sub-rule to the live how-tos that list it in fixes, in number order', () => {
  const books = fixture();
  writeFile(books.rulesRoot, {
    path: 'topology/howtos/entries/TOPOH-10.md',
    text: '---\nid: TOPOH-10\ntag: DRAFT\nfixes:\n  - TOPOR-03.1\n  - TOPOR-03.2\n---\n\n1. Step.\n',
  });
  writeFile(books.rulesRoot, {
    path: 'topology/howtos/entries/TOPOH-02.md',
    text: "---\nid: TOPOH-02\ntag: 'RETIRED'\nfixes:\n  - TOPOR-03.1\n---\n\n> No longer used.\n",
  });
  writeFile(books.rulesRoot, {
    path: 'topology/howtos/entries/TOPOH-03.md',
    text: '---\nid: TOPOH-03\ntag: DRAFT\n---\n\n1. Fixes nothing named.\n',
  });

  const fixing = regFixingHowtos(books);

  assert.deepEqual(Object.fromEntries(fixing), {
    'TOPOR-03.1': ['TOPOH-01', 'TOPOH-10'],
    'TOPOR-03.2': ['TOPOH-10'],
  });
});

test('reg --list --kind filters books by kind, combines with area prefix, and rejects unknown kinds', () => {
  const issues = spawnSync(process.execPath, [CLI, 'reg', '--list', '--kind', 'issues'], { encoding: 'utf8' });
  assert.equal(issues.status, 0, issues.stderr);
  const lines = issues.stdout.trim().split('\n');
  assert.ok(lines.length > 0);
  assert.ok(lines.every((id) => /^[A-Z]*I-\d+$/.test(id)));
  assert.ok(!lines.includes('TOPOR-01'));
  assert.ok(!lines.includes('TOPOD-01'));

  const topoIssues = spawnSync(process.execPath, [CLI, 'reg', '--list', 'TOPO', '--kind', 'issues'], {
    encoding: 'utf8',
  });
  assert.equal(topoIssues.status, 0, topoIssues.stderr);
  assert.ok(
    topoIssues.stdout
      .trim()
      .split('\n')
      .every((id) => id.startsWith('TOPOI-')),
  );

  const unknown = spawnSync(process.execPath, [CLI, 'reg', '--list', '--kind', 'nonexistent'], { encoding: 'utf8' });
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /no book has kind 'nonexistent'/);

  const withoutList = spawnSync(process.execPath, [CLI, 'reg', 'TOPOR-01', '--kind', 'rules'], { encoding: 'utf8' });
  assert.equal(withoutList.status, 2);
  assert.match(withoutList.stderr, /--kind requires --list/);
});

test('reg --list --severity filters issues by severity and rejects invalid values', () => {
  const high = spawnSync(process.execPath, [CLI, 'reg', '--list', '--kind', 'issues', '--severity', 'critical,high'], {
    encoding: 'utf8',
  });
  assert.equal(high.status, 0, high.stderr);
  const highIds = high.stdout.trim().split('\n').filter(Boolean);
  assert.ok(highIds.length > 0);
  assert.ok(!highIds.includes('TOPOI-24'));

  const lowTopo = spawnSync(
    process.execPath,
    [CLI, 'reg', '--list', 'TOPO', '--kind', 'issues', '--severity', 'low'],
    { encoding: 'utf8' },
  );
  assert.equal(lowTopo.status, 0, lowTopo.stderr);
  assert.ok(lowTopo.stdout.trim().split('\n').includes('TOPOI-24'));

  const invalid = spawnSync(process.execPath, [CLI, 'reg', '--list', '--kind', 'issues', '--severity', 'urgent'], {
    encoding: 'utf8',
  });
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /--severity expects one of/);

  const withoutList = spawnSync(process.execPath, [CLI, 'reg', 'TOPOI-24', '--severity', 'low'], { encoding: 'utf8' });
  assert.equal(withoutList.status, 2);
  assert.match(withoutList.stderr, /--severity requires --list/);
});

test('reg --kinds discovers all kinds dynamically and a new kind like facts works across list, area, and lookup', () => {
  const cliKinds = spawnSync(process.execPath, [CLI, 'reg', '--kinds'], { encoding: 'utf8' });
  assert.equal(cliKinds.status, 0, cliKinds.stderr);
  const lines = cliKinds.stdout.trim().split('\n');
  assert.ok(lines.includes('definitions (D)'));
  assert.ok(lines.includes('facts (F)'));
  assert.ok(lines.includes('howtos (H)'));
  assert.ok(lines.includes('issues (I)'));
  assert.ok(lines.includes('rules (R)'));

  const books = fixture();
  writeFile(books.kindsRoot, {
    path: 'reg-facts/KIND.json',
    text: JSON.stringify({ letter: 'F', noun: 'fact', plural: 'facts' }),
  });
  writeFile(books.rulesRoot, {
    path: 'topology/facts/README.md',
    text: '---\nkind: facts\nprefix: TOPO\n---\n',
  });
  writeFile(books.rulesRoot, {
    path: 'topology/facts/entries/TOPOF-01.md',
    text: '---\nid: TOPOF-01\ntag: RECORDED\n---\n\n## Fact\n\nRecorded host history.\n',
  });

  assert.ok(regKinds({ kindsRoot: books.kindsRoot }).some((k) => k.kind === 'facts' && k.letter === 'F'));
  assert.deepEqual(regList({ ...books, kind: 'facts' }), ['TOPOF-01']);
  // Area listing (`TOPO`) automatically includes the new `facts` kind without any hardcoded kind list.
  const areaIds = regList({ ...books, head: 'TOPO' });
  assert.ok(areaIds.includes('TOPOF-01'), areaIds.join(', '));
  assert.ok(areaIds.indexOf('TOPOD-02') < areaIds.indexOf('TOPOF-01'));
  assert.ok(areaIds.indexOf('TOPOF-01') < areaIds.indexOf('TOPOR-01'));
  assert.deepEqual(regLookup({ ...books, id: 'TOPOF-01', section: 'fact' }), {
    found: true,
    text: 'Recorded host history.',
  });
});
