import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { decideConsr01, decideConsr02, decideConsr03, decideConsr04 } from '../base/checks/consumer-tests-rules.ts';
import { checkRuleReply } from '../commands/check-rule.ts';
import { type NpmManifest, loadNpmManifest } from '../manifest.ts';

const SOURCE = fileURLToPath(new URL('../../../', import.meta.url));

function copyTree(): { readonly root: string; readonly manifest: () => NpmManifest; readonly cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-consumer-tests-rules-'));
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
      // File deleted in working tree.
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

async function onMutant<T>(files: readonly string[], mutate: () => void, decide: () => T | Promise<T>): Promise<T> {
  const saved = files.map((file) => [file, readFileSync(join(tree.root, file), 'utf8')] as const);
  try {
    mutate();
    return await decide();
  } finally {
    for (const [file, text] of saved) writeFileSync(join(tree.root, file), text);
  }
}

test('CONSR-01 holds on the real tree; CONSR-02..04 have zero violations on the real tree', async () => {
  assert.deepEqual(decideConsr01(tree.root, tree.manifest()).violations, []);
  assert.deepEqual(decideConsr02().violations, []);
  assert.deepEqual(decideConsr03(tree.root).violations, []);
  assert.deepEqual(decideConsr04(tree.root, tree.manifest()).violations, []);

  const r1 = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'CONSR-01' });
  assert.ok('reply' in r1);
  assert.equal(r1.reply.result, 'holds', JSON.stringify(r1.reply.items));

  const r2 = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'CONSR-02' });
  assert.ok('reply' in r2);
  assert.equal(r2.reply.result, 'undecided');
  assert.ok(r2.reply.items.some((i) => i.action === 'report'));

  const r4 = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'CONSR-04' });
  assert.ok('reply' in r4);
  assert.equal(r4.reply.result, 'undecided');
  assert.ok(r4.reply.items.some((i) => i.action === 'prompt' && i.subRule === 'CONSR-04.1'));
});

test('CONSR-01: missing test:consumer breaks .1; missing registered format breaks .2; missing test script breaks .3', async () => {
  const noScript = await onMutant(
    ['hardhat/v3/plugin/package.json'],
    () => editJson('hardhat/v3/plugin/package.json', (p) => delete p['scripts']['test:consumer']),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'CONSR-01' }),
  );
  assert.ok('reply' in noScript);
  assert.ok(noScript.reply.items.some((i) => i.action === 'fix' && i.subRule === 'CONSR-01.1'));

  const noFormat = await onMutant(
    ['npm-manifest.json'],
    () => editJson('npm-manifest.json', (m) => delete m['packages']['./hardhat/v3/plugin/pkg']['consumerTests']),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'CONSR-01' }),
  );
  assert.ok('reply' in noFormat);
  assert.ok(noFormat.reply.items.some((i) => i.action === 'fix' && i.subRule === 'CONSR-01.2'));

  const noTest = await onMutant(
    ['hardhat/v3/plugin/test-consumer/esm/package.json'],
    () => editJson('hardhat/v3/plugin/test-consumer/esm/package.json', (p) => (p['scripts']['test'] = '')),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'CONSR-01' }),
  );
  assert.ok('reply' in noTest);
  assert.ok(noTest.reply.items.some((i) => i.action === 'fix' && i.subRule === 'CONSR-01.3'));
});

test('CONSR-03.3: deleting hardhat/v2/plugin/test/node10-cjs-resolution.test.ts breaks .3', async () => {
  const traceFile = join(tree.root, 'hardhat/v2/plugin/test/node10-cjs-resolution.test.ts');
  const saved = readFileSync(traceFile, 'utf8');
  rmSync(traceFile);
  try {
    const r = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'CONSR-03' });
    assert.ok('reply' in r);
    assert.equal(r.reply.result, 'broken');
    assert.ok(r.reply.items.some((i) => i.action === 'fix' && i.subRule === 'CONSR-03.3'));
  } finally {
    writeFileSync(traceFile, saved);
  }
});

test('CONSR-04.1: dropping --test-concurrency=1 on a node --test consumer fixture breaks .1', async () => {
  const res = await onMutant(
    ['host-contracts-cleartext/v14/test-consumer/esm/package.json'],
    () =>
      editJson('host-contracts-cleartext/v14/test-consumer/esm/package.json', (p) => {
        p['scripts']['test'] = 'node --test test/*.test.ts';
      }),
    () => decideConsr04(tree.root, tree.manifest()),
  );
  assert.ok(res.violations.some((v) => v.subRule === 'CONSR-04.1'));
});
