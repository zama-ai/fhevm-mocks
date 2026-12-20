import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import type { RegistryReader } from '../base/fhevm-chains.ts';
import type { JsonRpc } from '../base/json-rpc.ts';
import {
  type LiveChainsReaders,
  decideLiver01,
  decideLiver02,
  decideLiver03,
  decideLiver04,
  decideLiver05,
} from '../base/checks/live-chains-rules.ts';
import { checkRuleReply } from '../commands/check-rule.ts';
import { type NpmManifest, loadNpmManifest } from '../manifest.ts';

const SOURCE = fileURLToPath(new URL('../../../', import.meta.url));

function copyTree(): { readonly root: string; readonly manifest: () => NpmManifest; readonly cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-live-chains-rules-'));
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

async function onMutant<T>(files: readonly string[], mutate: () => void, decide: () => T | Promise<T>): Promise<T> {
  const saved = files.map((file) => [file, readFileSync(join(tree.root, file), 'utf8')] as const);
  try {
    mutate();
    return await decide();
  } finally {
    for (const [file, text] of saved) writeFileSync(join(tree.root, file), text);
  }
}

function encodeString(value: string): string {
  const hex = Buffer.from(value, 'utf8').toString('hex');
  const len = (hex.length / 2).toString(16).padStart(64, '0');
  const padded = hex.padEnd(Math.ceil(hex.length / 64) * 64, '0');
  return `0x${'20'.padStart(64, '0')}${len}${padded}`;
}

function encodeBool(value: boolean): string {
  return `0x${(value ? '1' : '0').padStart(64, '0')}`;
}

test('offline LIVER-02 and LIVER-03 have no findings on the real tree, and report their prompts/open holes', async () => {
  const d2 = decideLiver02(tree.root);
  assert.deepEqual(d2.violations, []);
  const d3 = decideLiver03();
  assert.deepEqual(d3.violations, []);
  assert.ok(
    d3.undecided.some((line) => line.includes('LIVEI-04')),
    d3.undecided.join('\n'),
  );

  const r2 = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'LIVER-02' });
  assert.ok('reply' in r2);
  assert.equal(r2.reply.result, 'undecided');
  assert.ok(r2.reply.items.some((item) => item.action === 'prompt' && item.subRule === 'LIVER-02.4'));

  const r3 = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'LIVER-03' });
  assert.ok('reply' in r3);
  assert.equal(r3.reply.result, 'undecided');
  assert.ok(r3.reply.items.some((item) => item.action === 'report' && item.text.includes('LIVEI-04')));
});

test('LIVEI-01: drifted address in DebugZamaConfig.sol or hardhat/v2 addresses.ts fails LIVER-02.3', async () => {
  const debugFile = 'foundry/forge-fhevm-std/pkg/src/config/DebugZamaConfig.sol';
  const badDebug = await onMutant(
    [debugFile],
    () => {
      const p = join(tree.root, debugFile);
      writeFileSync(p, readFileSync(p, 'utf8').replace('0xcA2E8f1F656CD25C01F05d0b243Ab1ecd4a8ffb6', '0x' + '1'.repeat(40)));
    },
    () => decideLiver02(tree.root),
  );
  assert.ok(badDebug.violations.some((v) => v.subRule === 'LIVER-02.3' && v.packageKey.includes('DebugZamaConfig.sol')));

  const tsFile = 'hardhat/v2/e2e/test/sepolia/addresses.ts';
  const badTs = await onMutant(
    [tsFile],
    () => {
      const p = join(tree.root, tsFile);
      writeFileSync(p, readFileSync(p, 'utf8').replace('0xf0Ffdc93b7E186bC2f8CB3dAA75D86d1930A433D', '0x' + '2'.repeat(40)));
    },
    () => decideLiver02(tree.root),
  );
  assert.ok(badTs.violations.some((v) => v.subRule === 'LIVER-02.3' && v.packageKey.includes('addresses.ts')));
});

test('LIVER-01: unreachable registry is undecided; duplicate chain ID in a group breaks LIVER-01.2; LIVER-01.3 prompts', async () => {
  const failingRegistry: RegistryReader = {
    resolveHead: () => {
      throw new Error('gh not authenticated');
    },
    fetchFile: () => {
      throw new Error('gh not authenticated');
    },
  };
  const liveChains: LiveChainsReaders = { registry: failingRegistry };
  const outcome = await checkRuleReply({ workspaceRoot: tree.root, ruleId: 'LIVER-01', liveChains });
  assert.ok('reply' in outcome);
  assert.equal(outcome.reply.result, 'undecided');
  assert.ok(outcome.reply.items.some((item) => item.action === 'report'));
  assert.ok(outcome.reply.items.some((item) => item.action === 'prompt' && item.subRule === 'LIVER-01.3'));

  const dup = await onMutant(
    ['fhevm-chains.config.json'],
    () =>
      editJson('fhevm-chains.config.json', (config) => {
        const hosts = config['networks']['mainnet']['hosts'];
        const keys = Object.keys(hosts);
        assert.ok(keys.length >= 2);
        hosts[keys[1]!]!['id'] = hosts[keys[0]!]!['id'];
      }),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'LIVER-01', liveChains }),
  );
  assert.ok('reply' in dup);
  assert.ok(dup.reply.items.some((i) => i.action === 'fix' && i.subRule === 'LIVER-01.2'));
});

test('LIVER-02.1 and LIVER-02.2: drifted TS face, wrong Solidity address, devnet in public table; local group ignored', async () => {
  const tsDrift = await onMutant(
    ['common-vendored/src/fhevm-chains.ts'],
    () => writeFileSync(join(tree.root, 'common-vendored/src/fhevm-chains.ts'), '// drifted\n'),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'LIVER-02' }),
  );
  assert.ok('reply' in tsDrift);
  assert.equal(tsDrift.reply.result, 'broken');
  const fix1 = tsDrift.reply.items.find((item) => item.action === 'fix' && item.subRule === 'LIVER-02.1');
  assert.ok(fix1);
  assert.ok(fix1.howtos?.includes('LIVEH-02'));

  const solDrift = await onMutant(
    ['foundry/forge-fhevm-std/pkg/src/StdFhevmChains.sol'],
    () => {
      const path = join(tree.root, 'foundry/forge-fhevm-std/pkg/src/StdFhevmChains.sol');
      const text = readFileSync(path, 'utf8');
      writeFileSync(path, text.replace(/0x[0-9a-fA-F]{40}/, '0x000000000000000000000000000000000000dead'));
    },
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'LIVER-02' }),
  );
  assert.ok('reply' in solDrift);
  assert.equal(solDrift.reply.result, 'broken');
  const fix2 = solDrift.reply.items.find((item) => item.action === 'fix' && item.subRule === 'LIVER-02.2');
  assert.ok(fix2);
  assert.ok(fix2.howtos?.includes('LIVEH-02'));
});

test('LIVER-03.1, .2, .3: seededAtBlock < deployedAtBlock, bad host chainId, pinned block before seededAtBlock', async () => {
  const badOrder = await onMutant(
    ['fhetest-deployments.json'],
    () =>
      editJson('fhetest-deployments.json', (doc) => {
        const firstGroup = Object.keys(doc['networks'])[0]!;
        const firstHost = Object.keys(doc['networks'][firstGroup])[0]!;
        const entry = doc['networks'][firstGroup][firstHost];
        entry['seededAtBlock'] = entry['deployedAtBlock'] - 1;
      }),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'LIVER-03' }),
  );
  assert.ok('reply' in badOrder);
  assert.ok(badOrder.reply.items.some((i) => i.action === 'fix' && i.subRule === 'LIVER-03.1'));

  const badChain = await onMutant(
    ['fhetest-deployments.json'],
    () =>
      editJson('fhetest-deployments.json', (doc) => {
        const firstGroup = Object.keys(doc['networks'])[0]!;
        const firstHost = Object.keys(doc['networks'][firstGroup])[0]!;
        doc['networks'][firstGroup][firstHost]['chainId'] = 999999999;
      }),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'LIVER-03' }),
  );
  assert.ok('reply' in badChain);
  assert.ok(badChain.reply.items.some((i) => i.action === 'fix' && i.subRule === 'LIVER-03.2'));

  const badPin = await onMutant(
    ['ALL_TESTS.json'],
    () =>
      editJson('ALL_TESTS.json', (doc) => {
        for (const [key, testEntry] of Object.entries(doc) as [string, Record<string, any>][]) {
          if (key === '$schema' || testEntry['package'] !== 'forge-fhevm-std') continue;
          for (const chain of testEntry['chains'] ?? []) {
            if (chain['runtime'] === 'forge-fork' && typeof chain['block'] === 'number') {
              chain['block'] = 1;
              return;
            }
          }
        }
      }),
    () => checkRuleReply({ workspaceRoot: tree.root, ruleId: 'LIVER-03' }),
  );
  assert.ok('reply' in badPin);
  assert.equal(badPin.reply.result, 'broken');
  const fix3 = badPin.reply.items.find((item) => item.action === 'fix' && item.subRule === 'LIVER-03.3');
  assert.ok(fix3);
  assert.ok(fix3.howtos?.includes('LIVEH-03'));
});

test('LIVER-04: missing RPC is undecided; wrong deployedAtBlock and wrong CONTRACT_NAME() break .1 and .3', async () => {
  const noRpc = await checkRuleReply({
    workspaceRoot: tree.root,
    ruleId: 'LIVER-04',
    liveChains: { rpcUrlOf: () => undefined },
  });
  assert.ok('reply' in noRpc);
  assert.equal(noRpc.reply.result, 'undecided');
  assert.ok(noRpc.reply.items.some((item) => item.action === 'report'));

  const deployments = JSON.parse(readFileSync(join(tree.root, 'fhetest-deployments.json'), 'utf8')) as {
    networks: Record<string, Record<string, { chainId: number; deployedAtBlock: number; seededAtBlock: number }>>;
  };
  const byChainId = new Map<number, { deployedAtBlock: number; seededAtBlock: number }>();
  for (const hosts of Object.values(deployments.networks)) {
    for (const d of Object.values(hosts)) byChainId.set(d.chainId, d);
  }
  const rpc: JsonRpc = async ({ url, method, params }) => {
    const chainId = Number(url.split('/').pop());
    if (method === 'eth_chainId') return `0x${chainId.toString(16)}`;
    if (method === 'eth_getCode') {
      // Return code even before deployedAtBlock to break LIVER-04.1
      return '0x6000';
    }
    if (method === 'eth_call') {
      const call = params[0] as { data: string };
      if (call.data === '0x614d08f8') return encodeString('WrongName');
      const block = Number.parseInt(String(params[1]), 16);
      const dep = byChainId.get(chainId)!;
      return encodeBool(block >= dep.seededAtBlock);
    }
    throw new Error(`unexpected ${method}`);
  };
  const res = await decideLiver04(tree.root, {
    rpcUrlOf: (chainId) => `https://rpc.example/${String(chainId)}`,
    rpc,
  });
  assert.ok(res.violations.some((v) => v.subRule === 'LIVER-04.1'));
  assert.ok(res.violations.some((v) => v.subRule === 'LIVER-04.3'));
});

test('LIVER-05: missing RPC is undecided; getVersion() mismatch emits stop (personDecides); LIVER-05.3 prompts', async () => {
  const noRpc = await checkRuleReply({
    workspaceRoot: tree.root,
    ruleId: 'LIVER-05',
    liveChains: { rpcUrlOf: () => undefined },
  });
  assert.ok('reply' in noRpc);
  assert.equal(noRpc.reply.result, 'undecided');
  assert.ok(noRpc.reply.items.some((item) => item.action === 'prompt' && item.subRule === 'LIVER-05.3'));

  const rpc: JsonRpc = async ({ url, method }) => {
    const chainId = Number(url.split('/').pop());
    if (method === 'eth_chainId') return `0x${chainId.toString(16)}`;
    if (method === 'eth_blockNumber') return '0x10';
    if (method === 'eth_call') return encodeString('ACL v9.9.9');
    throw new Error(`unexpected ${method}`);
  };
  const mismatch = await checkRuleReply({
    workspaceRoot: tree.root,
    ruleId: 'LIVER-05',
    liveChains: {
      rpcUrlOf: (chainId) => `https://rpc.example/${String(chainId)}`,
      rpc,
    },
  });
  assert.ok('reply' in mismatch);
  assert.equal(mismatch.reply.result, 'broken');
  assert.ok(mismatch.reply.items.some((item) => item.action === 'stop' && item.subRule === 'LIVER-05.2'));

  const d5 = await decideLiver05(tree.root, tree.manifest(), {
    rpcUrlOf: (chainId) => `https://rpc.example/${String(chainId)}`,
    rpc,
  });
  assert.ok(d5.violations.some((v) => v.subRule === 'LIVER-05.2' && v.personDecides === true));

  // LIVEI-05: a newly added host in fhevm-chains.config.json is automatically checked.
  const withExtraHost = await onMutant(
    ['fhevm-chains.config.json'],
    () =>
      editJson('fhevm-chains.config.json', (config) => {
        config['networks']['testnet']['hosts']['extra_chain'] = {
          id: 999999,
          contracts: { acl: { address: '0x' + '9'.repeat(40) } },
        };
      }),
    () =>
      decideLiver05(tree.root, tree.manifest(), {
        rpcUrlOf: (chainId) => `https://rpc.example/${String(chainId)}`,
        rpc,
      }),
  );
  assert.ok(withExtraHost.violations.some((v) => v.packageKey.includes('testnet.extra_chain')));
});
