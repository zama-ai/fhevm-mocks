import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { regList, regLookup, regSections } from '../base/reg.ts';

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
  assert.equal(result.stderr, '🛑 TOPOD-99 has no entry in rules/topology/definitions/entries.\n');
});

test('reg --list lists every ID of every book, in number order within a book', () => {
  const books = fixture();

  assert.deepEqual(regList(books).toSorted(), ['R-07', 'TOPOD-02', 'TOPOR-01', 'TOPOR-02', 'TOPOR-10']);

  const topologyRules: readonly string[] = regList(books).filter((id: string) => id.startsWith('TOPOR-'));
  assert.deepEqual(topologyRules, ['TOPOR-01', 'TOPOR-02', 'TOPOR-10']);
});

test('reg --list <head> lists only the IDs that start with <head>-', () => {
  const books = fixture();

  assert.deepEqual(
    regList({
      ...books,
      head: 'TOPOR',
    }),
    ['TOPOR-01', 'TOPOR-02', 'TOPOR-10'],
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

test('reg --list prints the topology definitions from TOPOD-01 to TOPOD-13', () => {
  const result = spawnSync(process.execPath, [CLI, 'reg', '--list', 'TOPOD'], {
    encoding: 'utf8',
  });

  const expected: readonly string[] = Array.from(
    {
      length: 13,
    },
    (_: unknown, index: number) => `TOPOD-${String(index + 1).padStart(2, '0')}`,
  );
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
