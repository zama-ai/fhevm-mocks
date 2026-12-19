import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { decideGener01, decideGener02, decideGener03, decideGener05 } from '../base/checks/generations-rules.ts';
import type { GitRunner } from '../base/checks/generation-parity.ts';
import { checkRuleReply } from '../commands/check-rule.ts';
import { type NpmManifest, loadNpmManifest } from '../manifest.ts';
import { parseTestNpmManifest } from './helpers.ts';

const SOURCE = fileURLToPath(new URL('../../../', import.meta.url));
const FAMILY = 'host-contracts-cleartext';
const CURRENT = `./${FAMILY}/v14`;
const PREVIOUS = `./${FAMILY}/v13`;

type Decision = {
  readonly violations: readonly { readonly subRule?: string; readonly packageKey: string; readonly message: string }[];
  readonly undecided: readonly string[];
};

/** A copy of the real tree's committed and unignored files, in a fresh git repository: no build output. */
function copyTree(): { readonly root: string; readonly manifest: () => NpmManifest; readonly cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-generations-rules-'));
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

const tree = copyTree();
test.after(() => tree.cleanup());

function editJson(file: string, change: (value: Record<string, any>) => void): void {
  const value = JSON.parse(readFileSync(join(tree.root, file), 'utf8')) as Record<string, any>;
  change(value);
  writeFileSync(join(tree.root, file), `${JSON.stringify(value, undefined, 2)}\n`);
}

/** Runs a check on a mutant of the copy's files, then puts them back. */
async function onMutant<T>(files: readonly string[], mutate: () => void, decide: () => T | Promise<T>): Promise<T> {
  const saved = files.map((file) => [file, readFileSync(join(tree.root, file), 'utf8')] as const);
  try {
    mutate();
    return await decide();
  } finally {
    for (const [file, text] of saved) writeFileSync(join(tree.root, file), text);
  }
}

/** The real manifest, changed in memory: no file is written. */
function mutantManifest(change: (manifest: Record<string, any>) => void): NpmManifest {
  const manifest = structuredClone(tree.manifest()) as unknown as Record<string, any>;
  change(manifest);
  return manifest as unknown as NpmManifest;
}

function subRules(decision: Decision): string[] {
  return decision.violations.map((violation) => String(violation.subRule));
}

async function replyLines(ruleId: string): Promise<string[]> {
  const outcome = await checkRuleReply({ workspaceRoot: tree.root, ruleId });
  assert.ok('reply' in outcome);
  return outcome.reply.items.map((item) => `${item.action} ${item.subRule ?? ''}`.trim());
}

test('the copy of the real tree breaks no offline GENER rule', async () => {
  for (const decide of [decideGener01, decideGener02]) {
    assert.deepEqual(subRules(decide(tree.root, tree.manifest())), []);
  }
  for (const id of ['GENER-01']) {
    const outcome = await checkRuleReply({ workspaceRoot: tree.root, ruleId: id });
    assert.ok('reply' in outcome);
    assert.equal(outcome.reply.result, 'holds', `${id}: ${JSON.stringify(outcome.reply.items)}`);
  }
});

test('GENER-01.1: a family with no previous generation, from the schema', async () => {
  const decision = await onMutant(
    ['npm-manifest.json'],
    () => editJson('npm-manifest.json', (manifest) => delete manifest['generations'][FAMILY]['previous']),
    () => decideGener01(tree.root, tree.manifest()),
  );
  // With no previous generation, v13 is retired (GENER-01.3 and GENER-01.4 are in CEL).
  assert.deepEqual(subRules(decision).sort(), ['GENER-01.1']);
});

test('GENER-01.1: a family with no previous generation is a stop item, since only the user names one', async () => {
  const lines = await onMutant(
    ['npm-manifest.json'],
    () => editJson('npm-manifest.json', (manifest) => delete manifest['generations'][FAMILY]['previous']),
    () => replyLines('GENER-01'),
  );
  assert.ok(lines.includes('stop GENER-01.1'), lines.join(', '));
  assert.ok(!lines.includes('fix GENER-01.1'), lines.join(', '));
});

test('GENER-01.1: a third generation, from the schema', async () => {
  const decision = await onMutant(
    ['npm-manifest.json'],
    () =>
      editJson('npm-manifest.json', (manifest) => void (manifest['generations'][FAMILY]['older'] = `./${FAMILY}/v12`)),
    // The loader refuses the third key, so the manifest is read as written, as check --rule does.
    () =>
      decideGener01(tree.root, JSON.parse(readFileSync(join(tree.root, 'npm-manifest.json'), 'utf8')) as NpmManifest),
  );
  assert.deepEqual(subRules(decision), ['GENER-01.1']);
});

test('GENER-01.2: the loader refuses a previous generation equal to the current one, or not a dev package', async () => {
  const same = await onMutant(
    ['npm-manifest.json'],
    () =>
      editJson('npm-manifest.json', (manifest) => void (manifest['generations'][FAMILY]['previous']['path'] = CURRENT)),
    () => replyLines('GENER-01'),
  );
  // v13 is then retired, so its appliesTo entry and its copies are findings too.
  assert.ok(same.includes('fix GENER-01.2'), same.join(', '));
  assert.ok(
    same.every((line) => line.startsWith('fix GENER-01.')),
    same.join(', '),
  );
  const payload = await onMutant(
    ['npm-manifest.json'],
    () =>
      editJson(
        'npm-manifest.json',
        (manifest) => void (manifest['generations'][FAMILY]['previous']['path'] = `${PREVIOUS}/pkg`),
      ),
    () => replyLines('GENER-01'),
  );
  // v13 is then retired, so its appliesTo entry and its copies are findings too.
  assert.ok(payload.includes('fix GENER-01.2'), payload.join(', '));
  assert.ok(
    payload.every((line) => line.startsWith('fix GENER-01.')),
    payload.join(', '),
  );
});

test('GENER-01.3: appliesTo.generations names a retired generation and omits a live one; the order does not matter', async () => {
  const wrong = await onMutant(
    ['cleartext-config.json'],
    () => editJson('cleartext-config.json', (config) => void (config['appliesTo']['generations'] = ['v12', 'v14'])),
    () => replyLines('GENER-01'),
  );
  assert.ok(wrong.includes('fix GENER-01.3'), wrong.join(', '));
  const reordered = await onMutant(
    ['cleartext-config.json'],
    () => editJson('cleartext-config.json', (config) => void (config['appliesTo']['generations'] = ['v14', 'v13'])),
    () => replyLines('GENER-01'),
  );
  assert.deepEqual(reordered, []);
});

test('GENER-01.4 (CEL): a vendored destination under a retired generation', async () => {
  const lines = await onMutant(
    ['npm-manifest.json'],
    () =>
      editJson('npm-manifest.json', (value) => {
        value['packages'][`./${FAMILY}/v12/pkg`] = structuredClone(value['packages'][`${CURRENT}/pkg`]);
      }),
    () => replyLines('GENER-01'),
  );
  assert.ok(lines.includes('fix GENER-01.4'), lines.join(', '));
  assert.ok(lines.includes('fix GENER-01.6'), lines.join(', '));
});

test('GENER-01.5: a live generation receives no copy, or one entry writes two destination paths', () => {
  const missing = mutantManifest((value) => {
    value['packages'][`${PREVIOUS}/pkg`]['vendored'] = value['packages'][`${PREVIOUS}/pkg`]['vendored'].filter(
      (element: Record<string, any>) => element['relPath'] !== './ts/types',
    );
  });
  assert.deepEqual(subRules(decideGener01(tree.root, missing)), ['GENER-01.5']);
  const twoPaths = mutantManifest((value) => {
    for (const element of value['packages'][`${PREVIOUS}/pkg`]['vendored'])
      if (element['relPath'] === './ts/types') element['relPath'] = './ts/other';
  });
  assert.deepEqual(subRules(decideGener01(tree.root, twoPaths)), ['GENER-01.5']);
});

test('GENER-01.6: a file named for a generation lands in another one too', () => {
  const manifest = mutantManifest((value) => {
    for (const element of value['packages'][`${PREVIOUS}/pkg`]['vendored'])
      if (element['relPath'] === './ts') element['renamed'] = { 'cleartext-config.ts': 'cleartext-config-v14.ts' };
  });
  assert.deepEqual(subRules(decideGener01(tree.root, manifest)), ['GENER-01.6']);
});

test('GENER-02.1 (CEL): a consumer depends on the previous generation, or a generation depends on a retired one', async () => {
  const consumer = await onMutant(
    ['hardhat/v3/plugin/pkg/package.json'],
    () =>
      editJson('hardhat/v3/plugin/pkg/package.json', (pkg) => {
        pkg['dependencies'][`@fhevm/${FAMILY}`] = `file:../../../../${FAMILY}/v13/pkg`;
      }),
    () => replyLines('GENER-02'),
  );
  assert.ok(consumer.includes('fix GENER-02.1'), consumer.join(', '));
  const retired = await onMutant(
    ['npm-manifest.json'],
    () =>
      editJson('npm-manifest.json', (value) => {
        value['generations'][FAMILY]['previous']['path'] = `./${FAMILY}/v99`;
      }),
    () => replyLines('GENER-02'),
  );
  assert.ok(retired.includes('fix GENER-02.1'), retired.join(', '));
});

test('GENER-02.1 (CEL): a generation may depend on itself', async () => {
  const self = await onMutant(
    [`${FAMILY}/v13/package.json`],
    () =>
      editJson(`${FAMILY}/v13/package.json`, (pkg) => {
        pkg['devDependencies'] = { ...pkg['devDependencies'], [`@fhevm/${FAMILY}`]: 'file:./pkg' };
      }),
    () => replyLines('GENER-02'),
  );
  assert.ok(!self.includes('fix GENER-02.1'), self.join(', '));
});

test('GENER-02.2 (CEL): the current dev package on the previous one from a runtime field, or on its payload', async () => {
  const runtime = await onMutant(
    [`${FAMILY}/v14/package.json`],
    () =>
      editJson(`${FAMILY}/v14/package.json`, (pkg) => {
        pkg['dependencies'] = { ...pkg['dependencies'], [`@fhevm/${FAMILY}-v13-dev`]: 'file:../v13' };
      }),
    () => replyLines('GENER-02'),
  );
  assert.ok(runtime.includes('fix GENER-02.2'), runtime.join(', '));
  const payload = await onMutant(
    [`${FAMILY}/v14/package.json`],
    () =>
      editJson(`${FAMILY}/v14/package.json`, (pkg) => {
        pkg['devDependencies'] = { ...pkg['devDependencies'], 'hcc-v13-payload': 'file:../v13/pkg' };
      }),
    () => replyLines('GENER-02'),
  );
  assert.ok(payload.includes('fix GENER-02.2'), payload.join(', '));
});

test('GENER-02.3 (CEL): a range over the name the generations share', async () => {
  const lines = await onMutant(
    ['hardhat/v3/plugin/pkg/package.json'],
    () =>
      editJson('hardhat/v3/plugin/pkg/package.json', (pkg) => {
        pkg['dependencies'][`@fhevm/${FAMILY}`] = '^0.14.0';
      }),
    () => replyLines('GENER-02'),
  );
  assert.ok(lines.includes('fix GENER-02.3'), lines.join(', '));
});

test('GENER-02.4 (CEL): the previous payload is a member, or a dev package names no manifest package as its payload', async () => {
  const member = await onMutant(
    ['npm-manifest.json'],
    () => editJson('npm-manifest.json', (m) => void (m['packages'][`${PREVIOUS}/pkg`]['member'] = true)),
    () => replyLines('GENER-02'),
  );
  assert.ok(member.includes('fix GENER-02.4'), member.join(', '));
  const nowhere = await onMutant(
    ['npm-manifest.json'],
    () => editJson('npm-manifest.json', (m) => void (m['packages'][PREVIOUS]['publishedRelPath'] = `${PREVIOUS}/nope`)),
    () => replyLines('GENER-02'),
  );
  assert.ok(nowhere.includes('fix GENER-02.4'), nowhere.join(', '));
});

test('GENER-02.5 (CEL): the current generation has no test:upgrade, or the previous one has test:upgrade or test:upgrade:*', async () => {
  const none = await onMutant(
    [`${FAMILY}/v14/package.json`],
    () => editJson(`${FAMILY}/v14/package.json`, (pkg) => void delete pkg['scripts']['test:upgrade']),
    () => replyLines('GENER-02'),
  );
  assert.ok(none.includes('fix GENER-02.5'), none.join(', '));
  const left = await onMutant(
    [`${FAMILY}/v13/package.json`],
    () => editJson(`${FAMILY}/v13/package.json`, (pkg) => void (pkg['scripts']['test:upgrade'] = 'node upgrade.ts')),
    () => replyLines('GENER-02'),
  );
  assert.ok(left.includes('fix GENER-02.5'), left.join(', '));
  const prefixed = await onMutant(
    [`${FAMILY}/v13/package.json`],
    () =>
      editJson(`${FAMILY}/v13/package.json`, (pkg) => void (pkg['scripts']['test:upgrade:fast'] = 'node upgrade.ts')),
    () => replyLines('GENER-02'),
  );
  assert.ok(prefixed.includes('fix GENER-02.5'), prefixed.join(', '));
});

/** A git that answers the parity check: every ref resolves, and `diff` prints `changed`. */
function fakeGit(changed: readonly string[], missingCommit = false): GitRunner {
  return (args) => {
    if (args[0] === 'rev-parse' && args[1] === '--show-toplevel') return '/repo\n';
    if (args[0] === 'cat-file' && missingCommit) throw new Error('missing');
    if (args[0] === 'diff') return changed.map((path) => `M\t${FAMILY}/v13/${path}`).join('\n');
    return '';
  };
}

function parityManifest(differs: readonly string[]): NpmManifest {
  const dev = (gen: string) => ({
    kind: 'dev',
    name: `@fhevm/${FAMILY}-${gen}-dev`,
    private: true,
    member: true,
    publishedRelPath: `./${FAMILY}/${gen}/pkg`,
  });
  return parseTestNpmManifest({
    generations: {
      [FAMILY]: {
        current: CURRENT,
        previous: {
          path: PREVIOUS,
          origin: { repository: 'r', branch: 'b', pin: { commit: 'c'.repeat(40) }, differs },
        },
      },
    },
    packageJson: { published: { required: ['name'], excluded: [] } },
    packages: {
      '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
      [PREVIOUS]: dev('v13'),
      [CURRENT]: dev('v14'),
    },
  });
}

test('GENER-03: a changed file not in differs is .1, a listed file equal to the pin .2, a missing pin .3', () => {
  assert.deepEqual(subRules(decideGener03('/repo', parityManifest([]), fakeGit(['a.ts']))), ['GENER-03.1']);
  assert.deepEqual(subRules(decideGener03('/repo', parityManifest(['b.ts']), fakeGit([]))), ['GENER-03.2']);
  assert.deepEqual(subRules(decideGener03('/repo', parityManifest(['a.ts']), fakeGit(['a.ts']))), []);
});

test('GENER-03.3: a pin the clone lacks is reported, not a fix item', () => {
  const decision = decideGener03('/repo', parityManifest([]), fakeGit([], true));
  assert.deepEqual(subRules(decision), []);
  assert.ok(decision.undecided.some((line) => /^GENER-03\.3: pin\.commit .+ is not in this clone/.test(line)));
});

test('GENER-03: the reply reports .4, which no check reads, even when .1 to .3 hold', () => {
  const decision = decideGener03('/repo', parityManifest(['a.ts']), fakeGit(['a.ts']));
  assert.deepEqual(subRules(decision), []);
  assert.equal(decision.undecided.length, 1);
  assert.match(decision.undecided[0] ?? '', /GENER-03\.4.*GENEI-13/);
});

test('GENER-04.1: a cleartext face edited by hand, or missing', async () => {
  const face = `${FAMILY}/v14/scripts/cleartext-config.sh`;
  const edited = await onMutant(
    [face],
    () => writeFileSync(join(tree.root, face), `${readFileSync(join(tree.root, face), 'utf8')}# edited\n`),
    () => replyLines('GENER-04'),
  );
  assert.ok(edited.includes('fix GENER-04.1'), `expected fix GENER-04.1, got ${JSON.stringify(edited)}`);
  const missing = await onMutant(
    [face],
    () => rmSync(join(tree.root, face)),
    () => replyLines('GENER-04'),
  );
  assert.ok(missing.includes('fix GENER-04.1'), `expected fix GENER-04.1, got ${JSON.stringify(missing)}`);
});

test('GENER-02: the reply reports .6 and .7, which no check reads', async () => {
  const decision = decideGener02();
  assert.equal(decision.undecided.length, 1);
  assert.match(decision.undecided[0] ?? '', /GENER-02\.6.*GENER-02\.7.*GENEI-06.*GENEI-10/);
  const outcome = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'GENER-02' });
  assert.ok('reply' in outcome);
  assert.notEqual(outcome.reply.result, 'holds');
  assert.deepEqual(await replyLines('GENER-02'), ['report']);
});

test('GENER-04: the reply reports .2, which no check reads', async () => {
  const outcome = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'GENER-04' });
  assert.ok('reply' in outcome);
  assert.equal(outcome.reply.result, 'undecided');
  assert.deepEqual(await replyLines('GENER-04'), ['report']);
  assert.match(outcome.reply.items[0]?.text ?? '', /GENER-04\.2.*GENEI-14/);
});

test('GENER-05: nothing decides it, and the reply says why', async () => {
  const decision = decideGener05();
  assert.deepEqual(subRules(decision), []);
  assert.equal(decision.undecided.length, 1);
  assert.deepEqual(await replyLines('GENER-05'), ['report']);
});

test('a finding of a generation check that no GENER sub-rule states is never dropped', () => {
  const decision = decideGener02();
  assert.ok(decision.violations.every((violation) => violation.subRule?.startsWith('GENER-02.') === true));
});
