import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import type { DeploymentsGit } from '../base/checks/deployments.ts';
import { decideDeplr01, decideDeplr02, decideDeplr03, decideDeplr04 } from '../base/checks/deployments-rules.ts';
import { checkRuleReply } from '../commands/check-rule.ts';

const SOURCE = fileURLToPath(new URL('../../../', import.meta.url));

function copyTree(): { readonly root: string; readonly cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-deployments-rules-'));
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
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

const tree = copyTree();
test.after(() => tree.cleanup());

test('DEPLR-01, DEPLR-02, DEPLR-03 hold on the real tree', async () => {
  assert.deepEqual(decideDeplr01(tree.root).violations, []);
  assert.deepEqual(decideDeplr02(tree.root).violations, []);
  assert.deepEqual(decideDeplr03(tree.root).violations, []);

  for (const id of ['DEPLR-01', 'DEPLR-02', 'DEPLR-03']) {
    const outcome = await checkRuleReply({ workspaceRoot: tree.root, ruleId: id });
    assert.ok('reply' in outcome);
    assert.equal(outcome.reply.result, 'holds', `${id}: ${JSON.stringify(outcome.reply.items)}`);
    assert.deepEqual(outcome.reply.items, []);
  }
});

test('DEPLR-01: unknown chain folder breaks .1; gap in event sequence breaks .2; bad aborted name breaks .3', async () => {
  const badChain = join(tree.root, 'deployments', 'not_a_chain');
  mkdirSync(badChain, { recursive: true });
  try {
    const res = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'DEPLR-01' });
    assert.ok('reply' in res);
    assert.equal(res.reply.result, 'broken');
    assert.ok(res.reply.items.some((i) => i.action === 'fix' && i.subRule === 'DEPLR-01.1'));
  } finally {
    rmSync(badChain, { recursive: true, force: true });
  }

  const badStack = join(tree.root, 'deployments', 'ethereum_sepolia', 'test-gap-stack');
  mkdirSync(join(badStack, '01-hotfix-v14.1-2026-10-20'), { recursive: true });
  mkdirSync(join(badStack, 'aborted', 'bad-attempt-name'), { recursive: true });
  try {
    const d = decideDeplr01(tree.root);
    assert.ok(d.violations.some((v) => v.subRule === 'DEPLR-01.2'));
    assert.ok(d.violations.some((v) => v.subRule === 'DEPLR-01.3'));
  } finally {
    rmSync(badStack, { recursive: true, force: true });
  }
});

test('DEPLR-02: forge scratch breaks .1; wrong manifest chainId breaks .2', async () => {
  const sepoliaDir = join(tree.root, 'deployments', 'ethereum_sepolia');
  const stack = execFileSync('ls', [sepoliaDir], { encoding: 'utf8' }).trim().split('\n')[0]!;
  const event = execFileSync('ls', [join(sepoliaDir, stack)], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .find((n) => /^\d{2}-/.test(n))!;
  const eventDir = join(sepoliaDir, stack, event);
  const configFile = execFileSync('ls', [eventDir], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .find((n) => n.endsWith('.config.json'))!;
  const cfg = JSON.parse(readFileSync(join(eventDir, configFile), 'utf8')) as { outDir: string };
  const outDir = join(eventDir, cfg.outDir);
  const scratchDir = join(outDir, 'cache');
  mkdirSync(scratchDir, { recursive: true });
  try {
    const d = decideDeplr02(tree.root);
    assert.ok(d.violations.some((v) => v.subRule === 'DEPLR-02.1'));
  } finally {
    rmSync(scratchDir, { recursive: true, force: true });
  }

  const manifestPath = join(outDir, 'manifest.json');
  const saved = readFileSync(manifestPath, 'utf8');
  try {
    const m = JSON.parse(saved) as Record<string, unknown>;
    m['chainId'] = 999999;
    writeFileSync(manifestPath, `${JSON.stringify(m, undefined, 2)}\n`);
    const d = decideDeplr02(tree.root);
    assert.ok(d.violations.some((v) => v.subRule === 'DEPLR-02.2'));
  } finally {
    writeFileSync(manifestPath, saved);
  }
});

test('DEPLR-03: deploy with a previous field breaks .2', () => {
  const sepoliaDir = join(tree.root, 'deployments', 'ethereum_sepolia');
  const stack = execFileSync('ls', [sepoliaDir], { encoding: 'utf8' }).trim().split('\n')[0]!;
  const event = execFileSync('ls', [join(sepoliaDir, stack)], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .find((n) => n.startsWith('00-deploy-'))!;
  const eventDir = join(sepoliaDir, stack, event);
  const cfg = JSON.parse(readFileSync(join(eventDir, 'deploy.config.json'), 'utf8')) as { outDir: string };
  const manifestPath = join(eventDir, cfg.outDir, 'manifest.json');
  const saved = readFileSync(manifestPath, 'utf8');
  try {
    const m = JSON.parse(saved) as Record<string, unknown>;
    m['previous'] = { path: '../fake/manifest.json', sha256: '0'.repeat(64) };
    writeFileSync(manifestPath, `${JSON.stringify(m, undefined, 2)}\n`);
    const d = decideDeplr03(tree.root);
    assert.ok(d.violations.some((v) => v.subRule === 'DEPLR-03.2'));
  } finally {
    writeFileSync(manifestPath, saved);
  }
});

test('DEPLR-04: without --base is undecided + prompt .3; modified frozen record emits stop .1; bad relocation breaks .2', async () => {
  const noBase = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'DEPLR-04' });
  assert.ok('reply' in noBase);
  assert.equal(noBase.reply.result, 'undecided');
  assert.ok(noBase.reply.items.some((i) => i.action === 'report'));
  assert.ok(noBase.reply.items.some((i) => i.action === 'prompt' && i.subRule === 'DEPLR-04.3'));

  const modifiedFrozenGit: DeploymentsGit = {
    mergeBase: () => 'abc123',
    filesAt: () => ['deployments/ethereum_sepolia/stack-a/00-deploy-v13.0-2026-10-05/record/manifest.json'],
    changesSince: () => [
      { status: 'M', path: 'deployments/ethereum_sepolia/stack-a/00-deploy-v13.0-2026-10-05/record/manifest.json' },
    ],
  };
  const frozenReply = await checkRuleReply({
    workspaceRoot: tree.root,
    ruleId: 'DEPLR-04',
    base: 'main',
    deploymentsGit: modifiedFrozenGit,
  });
  assert.ok('reply' in frozenReply);
  assert.equal(frozenReply.reply.result, 'broken');
  assert.ok(frozenReply.reply.items.some((i) => i.action === 'stop' && i.subRule === 'DEPLR-04.1'));

  const badRelocGit: DeploymentsGit = {
    mergeBase: () => 'abc123',
    filesAt: () => [
      'deployments/ethereum_sepolia/legacy-a/deploy.config.json',
      'deployments/ethereum_sepolia/legacy-a/record/manifest.json',
    ],
    changesSince: () => [
      {
        status: 'R100',
        from: 'deployments/ethereum_sepolia/legacy-a/deploy.config.json',
        path: 'deployments/ethereum_sepolia/legacy-a/00-deploy-v13.0-2026-10-05/deploy.config.json',
      },
    ],
  };
  const reloc = decideDeplr04(tree.root, { base: 'main', git: badRelocGit });
  assert.ok(reloc.violations.some((v) => v.subRule === 'DEPLR-04.2'));

  const wrongRuleBase = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'DEPLR-01', base: 'main' });
  assert.ok('reply' in wrongRuleBase);
  assert.equal(wrongRuleBase.reply.result, 'undecided');
});
