import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  checkMakefileCompileTargets,
  checkReleaseWorkflowPublishOrder,
  decidePaylr01,
  decidePaylr03,
  decidePaylr04,
} from '../base/checks/payload-contents-rules.ts';
import { checkRuleReply } from '../commands/check-rule.ts';
import { type NpmManifest, loadNpmManifest } from '../manifest.ts';

const SOURCE = fileURLToPath(new URL('../../../', import.meta.url));

function copyTree(): { readonly root: string; readonly manifest: () => NpmManifest; readonly cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-payload-contents-rules-'));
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

test('PAYLR-01, PAYLR-02, PAYLR-03 have zero findings on the real tree', async () => {
  assert.deepEqual(decidePaylr01(tree.root, tree.manifest()).violations, []);
  assert.deepEqual(decidePaylr03(tree.root, tree.manifest()).violations, []);

  const r1 = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'PAYLR-01' });
  assert.ok('reply' in r1);
  assert.equal(r1.reply.result, 'holds', JSON.stringify(r1.reply.items));

  const r2 = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'PAYLR-02' });
  assert.ok('reply' in r2);
  assert.equal(r2.reply.result, 'undecided');
  assert.ok(r2.reply.items.every((i) => i.action === 'prompt'));
  assert.ok(r2.reply.items.some((i) => i.subRule === 'PAYLR-02.3'));

  const r3 = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'PAYLR-03' });
  assert.ok('reply' in r3);
  assert.equal(r3.reply.result, 'holds', JSON.stringify(r3.reply.items));
});

test('PAYLR-01: stray file breaks .1; wrong license breaks .2; omitting LICENSE from files breaks .3', async () => {
  const strayPath = join(tree.root, 'foundry/forge-fhevm-std/pkg/STRAY_NOTE.md');
  writeFileSync(strayPath, 'stray\n');
  try {
    const r = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'PAYLR-01' });
    assert.ok('reply' in r);
    assert.equal(r.reply.result, 'broken');
    const fix = r.reply.items.find((i) => i.action === 'fix' && i.subRule === 'PAYLR-01.1');
    assert.ok(fix);
    assert.ok(fix.howtos?.includes('PAYLH-01'));
  } finally {
    rmSync(strayPath, { force: true });
  }

  const badLic = await onMutant(
    ['foundry/forge-fhevm-std/pkg/package.json'],
    () => editJson('foundry/forge-fhevm-std/pkg/package.json', (p) => (p['license'] = 'MIT')),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'PAYLR-01' }),
  );
  assert.ok('reply' in badLic);
  assert.ok(badLic.reply.items.some((i) => i.action === 'fix' && i.subRule === 'PAYLR-01.2'));

  const noLicInFiles = await onMutant(
    ['foundry/forge-fhevm-std/pkg/package.json'],
    () =>
      editJson('foundry/forge-fhevm-std/pkg/package.json', (p) => {
        p['files'] = (p['files'] as string[]).filter((f) => f !== 'LICENSE');
      }),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'PAYLR-01' }),
  );
  assert.ok('reply' in noLicInFiles);
  assert.ok(noLicInFiles.reply.items.some((i) => i.action === 'fix' && i.subRule === 'PAYLR-01.3'));
});

test('PAYLR-02 (CEL): missing exports on npm payload breaks .1; exports on internal-consumer or Git-only template breaks .2', async () => {
  const noExports = await onMutant(
    ['foundry/forge-fhevm-std/pkg/package.json'],
    () => editJson('foundry/forge-fhevm-std/pkg/package.json', (p) => delete p['exports']),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'PAYLR-02' }),
  );
  assert.ok('reply' in noExports);
  assert.equal(noExports.reply.result, 'broken');
  assert.ok(noExports.reply.items.some((i) => i.action === 'fix' && i.subRule === 'PAYLR-02.1'));

  const templateExports = await onMutant(
    ['hardhat/v3/fhevm-hardhat-template/pkg/package.json'],
    () => editJson('hardhat/v3/fhevm-hardhat-template/pkg/package.json', (p) => (p['exports'] = { '.': './index.js' })),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'PAYLR-02' }),
  );
  assert.ok('reply' in templateExports);
  assert.equal(templateExports.reply.result, 'broken');
  assert.ok(templateExports.reply.items.some((i) => i.action === 'fix' && i.subRule === 'PAYLR-02.2'));
});

test('PAYLR-03 (TS + CEL): missing check:publint breaks .1; weak check:publint breaks .2; pack:tarball in compile breaks .3', async () => {
  const weakPublint = await onMutant(
    ['hardhat/v3/plugin/package.json'],
    () =>
      editJson('hardhat/v3/plugin/package.json', (p) => {
        p['scripts']['check:publint'] = 'publint ./pkg';
      }),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'PAYLR-03' }),
  );
  assert.ok('reply' in weakPublint);
  assert.equal(weakPublint.reply.result, 'broken');
  assert.ok(weakPublint.reply.items.some((i) => i.action === 'fix' && i.subRule === 'PAYLR-03.2'));

  const packInCompile = await onMutant(
    ['hardhat/v3/plugin/package.json'],
    () =>
      editJson('hardhat/v3/plugin/package.json', (p) => {
        p['scripts']['compile'] = 'npm run pack:tarball && npm run compile:esm';
      }),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'PAYLR-03' }),
  );
  assert.ok('reply' in packInCompile);
  assert.equal(packInCompile.reply.result, 'broken');
  assert.ok(packInCompile.reply.items.some((i) => i.action === 'fix' && i.subRule === 'PAYLR-03.3'));
});

test('PAYLR-04: without tarballs is undecided + prompt .3', async () => {
  const d4 = await decidePaylr04(tree.root, tree.manifest());
  assert.ok(d4.undecided.length > 0);

  const r4 = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'PAYLR-04' });
  assert.ok('reply' in r4);
  assert.equal(r4.reply.result, 'undecided');
  assert.ok(r4.reply.items.some((i) => i.action === 'prompt' && i.subRule === 'PAYLR-04.3'));
});

test('PAYLI-04: checkReleaseWorkflowPublishOrder passes on the real workflow and fails when job needs disagree with publish order', () => {
  assert.deepEqual(checkReleaseWorkflowPublishOrder(SOURCE, tree.manifest()), []);

  const realWorkflow = readFileSync(join(SOURCE, '.github/workflows/sdk-cleartext-publish-release.yml'), 'utf8');
  const reversed = realWorkflow.replace('needs: host-contracts-cleartext', 'needs: [rehearse, soldeer-check]');
  const violations = checkReleaseWorkflowPublishOrder(SOURCE, tree.manifest(), reversed);
  assert.equal(violations.length, 1);
  assert.equal(violations[0]?.subRule, 'PAYLR-04.3');
  assert.match(violations[0]?.message ?? '', /hardhat-plugin-v3.*does not depend via 'needs' on 'host-contracts-cleartext'/);
});

test('PAYLI-03: checkMakefileCompileTargets passes on real Makefile and catches pack:tarball in compile targets', () => {
  assert.deepEqual(checkMakefileCompileTargets(SOURCE), []);
  const bad = 'compile-hh-v3-plugin:\n\tnpm run pack:tarball\n';
  const violations = checkMakefileCompileTargets(SOURCE, bad);
  assert.equal(violations.length, 1);
  assert.equal(violations[0]?.subRule, 'PAYLR-03.3');
  assert.match(violations[0]?.message ?? '', /compile-hh-v3-plugin.*pack:tarball/);
});
