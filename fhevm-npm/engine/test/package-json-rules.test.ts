import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  decidePkgfr01,
  decidePkgfr02,
  decidePkgfr03,
  decidePkgfr04,
  decidePkgfr05,
} from '../base/checks/package-json-rules.ts';
import { type CheckItem, checkRule, checkRuleReply } from '../commands/check-rule.ts';
import { type NpmManifest, loadNpmManifest } from '../manifest.ts';

const SOURCE = fileURLToPath(new URL('../../../', import.meta.url));

type Tree = {
  readonly root: string;
  readonly manifest: () => NpmManifest;
  readonly cleanup: () => void;
};

type Decision = {
  readonly violations: readonly {
    readonly subRule?: string;
    readonly packageKey: string;
    readonly message: string;
  }[];
  readonly undecided: readonly string[];
};

/** A copy of the real tree's committed and unignored files, in a fresh git repository: no build output. */
function copyTree(): Tree {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-package-json-rules-'));
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: SOURCE,
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean);
  for (const file of files) {
    try {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      cpSync(join(SOURCE, file), join(root, file));
    } catch {
      // A file deleted in the working tree but still in the index: the copy goes without it.
    }
  }
  execFileSync('git', ['init', '--quiet', root]);
  return {
    root,
    manifest: () => loadNpmManifest(join(root, 'npm-manifest.json')),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

function editJson(
  root: string,
  file: string,
  change: (value: Record<string, any>) => Record<string, any> | void,
): void {
  const value = JSON.parse(readFileSync(join(root, file), 'utf8')) as Record<string, any>;
  const changed = change(value) ?? value;
  writeFileSync(join(root, file), `${JSON.stringify(changed, undefined, 2)}\n`);
}

function lines(decision: Decision): string[] {
  return decision.violations.map((violation) => `${String(violation.subRule)} ${violation.packageKey}`);
}

const tree = copyTree();
test.after(() => tree.cleanup());

/** Runs a check on a mutant of the copy, then puts the changed files back. */
function onMutant(files: readonly string[], mutate: () => void, decide: () => Decision): Decision {
  const saved = files.map((file) => [file, readFileSync(join(tree.root, file), 'utf8')] as const);
  try {
    mutate();
    return decide();
  } finally {
    for (const [file, text] of saved) writeFileSync(join(tree.root, file), text);
  }
}

async function onMutantAsync<T>(files: readonly string[], mutate: () => void, run: () => Promise<T>): Promise<T> {
  const saved = files.map((file) => [file, readFileSync(join(tree.root, file), 'utf8')] as const);
  try {
    mutate();
    return await run();
  } finally {
    for (const [file, text] of saved) writeFileSync(join(tree.root, file), text);
  }
}

test('the copy of the real tree breaks no PKGFR rule', () => {
  for (const decide of [decidePkgfr01, decidePkgfr02, decidePkgfr03, decidePkgfr04, decidePkgfr05]) {
    assert.deepEqual(lines(decide(tree.root, tree.manifest())), []);
  }
});

test('PKGFR-01: a missing build output is not decided, never a finding', () => {
  const decision = decidePkgfr01(tree.root, tree.manifest());
  assert.deepEqual(lines(decision), []);
  assert.ok(decision.undecided.length > 0);
  assert.ok(decision.undecided.every((reason) => reason.includes('run make compile')));
});

test('PKGFR-01: a missing exact target is .1, a missing wildcard folder .2', () => {
  const decision = onMutant(
    ['common/package.json'],
    () =>
      editJson(tree.root, 'common/package.json', (pkg) => {
        pkg['exports']['./missing.ts'] = './src/missing.ts';
        pkg['exports']['./gone/*'] = './gone/*';
      }),
    () => decidePkgfr01(tree.root, tree.manifest()),
  );
  assert.deepEqual(lines(decision), ['PKGFR-01.1 ./common/package.json', 'PKGFR-01.2 ./common/package.json']);
});

test('PKGFR-01: a build output that git tracks to make a target exist is .4, once per file and package.json', () => {
  const output = 'hardhat/v3/plugin/pkg/_types/index.d.ts';
  mkdirSync(dirname(join(tree.root, output)), { recursive: true });
  writeFileSync(join(tree.root, output), 'export {};\n');
  try {
    // Ignored: a build writes it. Before git tracks it, the target exists and nothing is wrong.
    assert.deepEqual(lines(decidePkgfr01(tree.root, tree.manifest())), []);
    execFileSync('git', ['add', '--force', '--', output], { cwd: tree.root });
    const decision = decidePkgfr01(tree.root, tree.manifest());
    // The exact target of the published package.json, and the wildcard folder of the one beside it.
    assert.deepEqual(lines(decision), [
      'PKGFR-01.4 ./hardhat/v3/plugin/package.json',
      'PKGFR-01.4 ./hardhat/v3/plugin/pkg/package.json',
    ]);
    assert.ok(decision.violations.every((violation) => violation.message.includes(output)));
  } finally {
    execFileSync('git', ['rm', '--cached', '--quiet', '--ignore-unmatch', '--', output], { cwd: tree.root });
    rmSync(join(tree.root, 'hardhat/v3/plugin/pkg/_types'), { recursive: true, force: true });
  }
});

test('PKGFR-01: an empty main is not decided under .3', () => {
  const decision = onMutant(
    ['common/package.json'],
    () => editJson(tree.root, 'common/package.json', (pkg) => void (pkg['main'] = '')),
    () => decidePkgfr01(tree.root, tree.manifest()),
  );
  assert.deepEqual(lines(decision), []);
  assert.equal(decision.undecided.length, 1);
  assert.match(decision.undecided[0]!, /^PKGFR-01\.3 is not decided: Invalid package\.json .*common\/package\.json/s);
});

test('PKGFR-02: an absent type is .1, a wrong consumer type .2, a wrong manifest type .3', async () => {
  const consumer = 'host-contracts-cleartext/v14/test-consumer/cjs/package.json';
  const result = await onMutantAsync(
    ['common/package.json', consumer, 'npm-manifest.json'],
    () => {
      editJson(tree.root, 'common/package.json', (pkg) => void delete pkg['type']);
      editJson(tree.root, consumer, (pkg) => void (pkg['type'] = 'module'));
      editJson(
        tree.root,
        'npm-manifest.json',
        (manifest) => void (manifest['packages']['./hardhat/v3/e2e']['type'] = 'cjs'),
      );
    },
    () => checkRule({ ruleId: 'PKGFR-02', workspaceRoot: tree.root }),
  );
  assert.deepEqual(result.findings.map((line) => line.split(':')[0]).sort(), [
    'PKGFR-02.1 ./common',
    'PKGFR-02.2 ./host-contracts-cleartext/v14/test-consumer/cjs',
    // A changed type also changes the declared module formats.
    'PKGFR-02.3 ./common',
    'PKGFR-02.3 ./hardhat/v3/e2e',
    'PKGFR-02.3 ./host-contracts-cleartext/v14/test-consumer/cjs',
  ]);
});

test('PKGFR-02: a type the loader refuses is not decided under .1', () => {
  const decision = onMutant(
    ['common/package.json'],
    () => editJson(tree.root, 'common/package.json', (pkg) => void (pkg['type'] = 'esm')),
    () => decidePkgfr02(tree.root, tree.manifest()),
  );
  assert.deepEqual(lines(decision), []);
  assert.match(decision.undecided.join('\n'), /^PKGFR-02\.1 is not decided: Invalid package\.json/);
});

test('PKGFR-03: a missing required field is .1, an excluded one .2', async () => {
  const published = 'hardhat/v3/plugin/pkg/package.json';
  const result = await onMutantAsync(
    [published, 'npm-manifest.json'],
    () => {
      editJson(tree.root, published, (pkg) => void delete pkg['description']);
      editJson(
        tree.root,
        'npm-manifest.json',
        (manifest) => void manifest['packageJson']['dev']['excluded'].push('scripts'),
      );
    },
    () => checkRule({ ruleId: 'PKGFR-03', workspaceRoot: tree.root }),
  );
  const found = result.findings.map((line) => line.split(':')[0]);
  assert.ok(found.includes('PKGFR-03.1 ./hardhat/v3/plugin/pkg'), found.join('\n'));
  assert.ok(
    found.some((line) => line?.startsWith('PKGFR-03.2 ')),
    found.join('\n'),
  );
  assert.ok(
    found.every((line) => /^PKGFR-03\.[12] /.test(line ?? '')),
    found.join('\n'),
  );
});

test('PKGFR-04: key order is .1, scripts order .2, a // key .3', async () => {
  const result = await onMutantAsync(
    ['common/package.json'],
    () =>
      editJson(tree.root, 'common/package.json', (pkg) => {
        const { name, ...rest } = pkg;
        return {
          ...rest,
          name,
          '//': 'a comment',
          scripts: { zz: 'true', aa: 'true' },
        };
      }),
    () => checkRule({ ruleId: 'PKGFR-04', workspaceRoot: tree.root }),
  );
  assert.deepEqual(result.findings.map((line) => line.split(':')[0]).sort(), [
    'PKGFR-04.1 ./common/package.json',
    'PKGFR-04.2 ./common/package.json',
    'PKGFR-04.3 ./common/package.json',
  ]);
});

test('PKGFR-05: an engines.node out of form is .1, a @types/node of another major .2', async () => {
  const result = await onMutantAsync(
    ['package.json', 'common/package.json'],
    () => {
      editJson(tree.root, 'package.json', (pkg) => void (pkg['engines']['node'] = '^22.0.0'));
      editJson(tree.root, 'common/package.json', (pkg) => {
        pkg['devDependencies']['@types/node'] = '^20.0.0';
      });
    },
    () => checkRule({ ruleId: 'PKGFR-05', workspaceRoot: tree.root }),
  );
  assert.deepEqual(result.findings.map((line) => line.split(':')[0]).sort(), ['PKGFR-05.1 .', 'PKGFR-05.2 ./common']);
});

test('PKGFR-05: an engines.node the loader refuses is not decided under .1', () => {
  const decision = onMutant(
    ['package.json'],
    () => editJson(tree.root, 'package.json', (pkg) => void (pkg['engines']['node'] = 22)),
    () => decidePkgfr05(tree.root, tree.manifest()),
  );
  assert.deepEqual(lines(decision), []);
  assert.match(decision.undecided.join('\n'), /^PKGFR-05\.1 is not decided: Invalid package\.json/);
});

test('check --rule PKGFR-04 prints each finding under its sub-rule', async () => {
  const file = join(tree.root, 'common/package.json');
  const saved = readFileSync(file, 'utf8');
  try {
    editJson(tree.root, 'common/package.json', (pkg) => void (pkg['//'] = 'a comment'));
    const result = await checkRule({ ruleId: 'PKGFR-04', workspaceRoot: tree.root });
    assert.equal(result.exitCode, 1);
    assert.deepEqual(
      result.findings.map((line) => line.split(':')[0]),
      ['PKGFR-04.3 ./common/package.json'],
    );
  } finally {
    writeFileSync(file, saved);
  }
});

// check --rule <ID> --json: the reply of the rule-book preamble, for the package.json fields book.

test('--json: PKGFR-02, PKGFR-04 and PKGFR-05 hold on the copy; PKGFR-03 is "undecided" with the prompt of PKGFR-03.4; PKGFR-01, with no build output, is "undecided" with "report" items', async () => {
  for (const ruleId of ['PKGFR-02', 'PKGFR-04', 'PKGFR-05']) {
    const outcome = await checkRuleReply({ ruleId, workspaceRoot: tree.root });
    const text = JSON.stringify(outcome, undefined, 2);
    assert.ok('reply' in outcome, text);
    assert.deepEqual(outcome.reply, { rule: ruleId, result: 'holds', items: [] }, text);
  }

  const prompted = await checkRuleReply({ ruleId: 'PKGFR-03', workspaceRoot: tree.root });
  assert.ok('reply' in prompted);
  assert.deepEqual(prompted.reply, {
    rule: 'PKGFR-03',
    result: 'undecided',
    items: [
      {
        action: 'prompt',
        subRule: 'PKGFR-03.4',
        text: 'no script decides PKGFR-03.4: run the prompt',
        prompt: { file: 'fhevm-npm/rules/package-json/checks/PKGFR-03.4.prompt.md', freshSubagent: false },
      },
    ],
  });

  const outcome = await checkRuleReply({ ruleId: 'PKGFR-01', workspaceRoot: tree.root });
  const text = JSON.stringify(outcome, undefined, 2);
  assert.ok('reply' in outcome, text);
  assert.equal(outcome.reply.result, 'undecided', text);
  assert.ok(outcome.reply.items.length > 0, text);
  assert.ok(
    outcome.reply.items.every((item: CheckItem) => item.action === 'report' && item.text.includes('run make compile')),
    text,
  );
});

test('--json: a broken PKGFR-04 is a "fix" item under its sub-rule, with the how-to that fixes it', async () => {
  const file = join(tree.root, 'common/package.json');
  const saved = readFileSync(file, 'utf8');
  try {
    editJson(tree.root, 'common/package.json', (pkg) => void (pkg['scripts'] = { zz: 'true', aa: 'true' }));
    const outcome = await checkRuleReply({ ruleId: 'PKGFR-04', workspaceRoot: tree.root });
    const text = JSON.stringify(outcome, undefined, 2);

    assert.ok('reply' in outcome, text);
    assert.equal(outcome.reply.result, 'broken', text);
    assert.equal(outcome.reply.items.length, 1, text);
    assert.equal(outcome.reply.items[0]?.action, 'fix', text);
    assert.equal(outcome.reply.items[0]?.subRule, 'PKGFR-04.2', text);
    assert.equal(outcome.reply.items[0]?.place, './common/package.json', text);
    assert.deepEqual(outcome.reply.items[0]?.howtos, ['PKGFH-07'], text);
    assert.equal(outcome.exitCode, 1, text);
  } finally {
    writeFileSync(file, saved);
  }
});
