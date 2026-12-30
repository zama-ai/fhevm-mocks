import type { TestContext } from 'node:test';
import type { RegistryReader } from '../base/fhevm-chains.ts';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { NETWORK_GROUPS_CONFIG_FILE, chainsConfigPath, renderChainsConfig } from '../base/fhevm-chains.ts';
import { checkFhevmChainsOrigin } from '../commands/check-fhevm-chains-origin.ts';

const PIN = 'a'.repeat(40);

const GROUPS = {
  mainnet: {
    registryFile: 'dist/mainnet.json',
    relayerUrl: 'https://relayer.mainnet.example',
    canonicalHost: 'ethereum',
  },
  testnet: {
    registryFile: 'dist/testnet.json',
    relayerUrl: 'https://relayer.testnet.example',
    canonicalHost: 'ethereum',
  },
  devnet: {
    registryFile: 'dist/devnet.json',
    relayerUrl: 'https://relayer.devnet.example',
    canonicalHost: 'ethereum',
  },
};

/**
 * A workspace holding the groups file the renderer reads its relayers and registry files from.
 */
function _makeWorkspace(): string {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-chains-'));
  writeFileSync(join(workspace, NETWORK_GROUPS_CONFIG_FILE), JSON.stringify({ groups: GROUPS }));
  return workspace;
}
const _ADDR = (last: string): string => `0x${'1'.repeat(39)}${last}`;

function _registry(overrides?: { readonly dropContract?: string; readonly moveChain?: string }): string {
  const contracts: Record<
    string,
    {
      address: string;
      chain: string;
    }
  > = {
    ACL_HOST: {
      address: _ADDR('a'),
      chain: 'ethereum',
    },
    FHEVM_EXECUTOR: {
      address: _ADDR('b'),
      chain: 'ethereum',
    },
    HCU_LIMIT: {
      address: _ADDR('c'),
      chain: 'ethereum',
    },
    INPUT_VERIFIER: {
      address: _ADDR('d'),
      chain: 'ethereum',
    },
    KMS_GENERATION_HOST: {
      address: _ADDR('e'),
      chain: 'ethereum',
    },
    KMS_VERIFIER: {
      address: _ADDR('f'),
      chain: 'ethereum',
    },
    PAUSER_SET_HOST: {
      address: _ADDR('0'),
      chain: 'ethereum',
    },
    PROTOCOL_CONFIG: {
      address: _ADDR('1'),
      chain: 'ethereum',
    },
    // A second host chain, discovered from its prefixed ACL_HOST; no KMS_GENERATION_HOST on purpose.
    POLY_ACL_HOST: {
      address: _ADDR('2'),
      chain: 'poly',
    },
    POLY_FHEVM_EXECUTOR: {
      address: _ADDR('3'),
      chain: 'poly',
    },
    POLY_HCU_LIMIT: {
      address: _ADDR('4'),
      chain: 'poly',
    },
    POLY_INPUT_VERIFIER: {
      address: _ADDR('5'),
      chain: 'poly',
    },
    POLY_KMS_VERIFIER: {
      address: _ADDR('6'),
      chain: 'poly',
    },
    POLY_PAUSER_SET_HOST: {
      address: _ADDR('7'),
      chain: 'poly',
    },
    POLY_PROTOCOL_CONFIG: {
      address: _ADDR('8'),
      chain: 'poly',
    },
    CIPHERTEXT_COMMITS: {
      address: _ADDR('9'),
      chain: 'gw',
    },
    DECRYPTION: {
      address: _ADDR('aa').slice(0, 42),
      chain: 'gw',
    },
    GATEWAY_CONFIG: {
      address: _ADDR('b'),
      chain: 'gw',
    },
    INPUT_VERIFICATION: {
      address: _ADDR('c'),
      chain: 'gw',
    },
    KMS_GENERATION: {
      address: _ADDR('d'),
      chain: 'gw',
    },
    MULTICHAIN_ACL: {
      address: _ADDR('e'),
      chain: 'gw',
    },
    PAUSER_SET_GATEWAY: {
      address: _ADDR('f'),
      chain: 'gw',
    },
  };
  if (overrides?.dropContract !== undefined) delete contracts[overrides.dropContract];
  if (overrides?.moveChain !== undefined) contracts[overrides.moveChain]!.chain = 'elsewhere';
  return JSON.stringify({
    chains: {
      ethereum: { chain_id: 1 },
      poly: { chain_id: 137 },
      gw: { chain_id: 261131 },
    },
    contracts,
  });
}

function _fakeReader(text: string, head: string = PIN): RegistryReader {
  return {
    fetchFile: (path: string, ref: string) => {
      assert.match(path, /^dist\/(mainnet|testnet|devnet)\.json$/);
      assert.equal(ref, head, 'the check must fetch at the registry HEAD');
      return text;
    },
    resolveHead: () => head,
  };
}

test('renders every network group: discovered hosts, complete gateway set, pinned source header', async () => {
  const workspace = _makeWorkspace();
  try {
    const text = await renderChainsConfig({
      workspaceRoot: workspace,
      reader: _fakeReader(_registry()),
      fetchRef: PIN,
    });
    const parsed = JSON.parse(text) as {
      $schema: string;
      source: {
        commit: string;
        files: string[];
      };
      networks: Record<
        string,
        {
          relayerUrl: string;
          canonicalHost: string;
          gateway: { id: number };
          hosts: Record<string, unknown>;
        }
      >;
    };
    assert.equal(parsed.$schema, './fhevm-npm/schemas/fhevm-chains.config.schema.json');
    assert.equal(parsed.source.commit, PIN);
    assert.deepEqual(Object.keys(parsed.networks), ['mainnet', 'testnet', 'devnet']);
    assert.equal(parsed.networks['mainnet']?.relayerUrl, 'https://relayer.mainnet.example');
    assert.equal(parsed.networks['devnet']?.relayerUrl, 'https://relayer.devnet.example');
    assert.deepEqual(parsed.source.files, ['dist/mainnet.json', 'dist/testnet.json', 'dist/devnet.json']);
    assert.equal(parsed.networks['mainnet']?.gateway.id, 261131);
    assert.deepEqual(Object.keys(parsed.networks['mainnet']?.hosts ?? {}), ['ethereum', 'poly']);
    // D-14: every group names its one canonical chain, by the key of one of its hosts.
    assert.equal(parsed.networks['mainnet']?.canonicalHost, 'ethereum');
    assert.deepEqual(Object.keys(parsed.networks['testnet'] ?? {}), [
      'relayerUrl',
      'canonicalHost',
      'gateway',
      'hosts',
    ]);

    const hosts = parsed.networks['mainnet']?.hosts as Record<string, { contracts: Record<string, unknown> }>;
    assert.ok('kmsGeneration' in (hosts['ethereum']?.contracts ?? {}));
    assert.ok(!('kmsGeneration' in (hosts['poly']?.contracts ?? {})), 'optional face is omitted, not failed');
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test('refuses a registry missing a required contract, or one on the wrong chain', async () => {
  const workspace = _makeWorkspace();
  try {
    await assert.rejects(
      renderChainsConfig({
        workspaceRoot: workspace,
        reader: _fakeReader(_registry({ dropContract: 'POLY_KMS_VERIFIER' })),
        fetchRef: PIN,
      }),
      /registry has no POLY_KMS_VERIFIER/,
    );
    await assert.rejects(
      renderChainsConfig({
        workspaceRoot: workspace,
        reader: _fakeReader(_registry({ moveChain: 'GATEWAY_CONFIG' })),
        fetchRef: PIN,
      }),
      /GATEWAY_CONFIG is on chain 'elsewhere'/,
    );
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test('refuses a canonical host that the registry of its group does not hold', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-chains-'));
  try {
    const groups = {
      ...GROUPS,
      testnet: {
        ...GROUPS.testnet,
        canonicalHost: 'sepolia',
      },
    };
    writeFileSync(join(workspace, NETWORK_GROUPS_CONFIG_FILE), JSON.stringify({ groups }));
    await assert.rejects(
      renderChainsConfig({
        workspaceRoot: workspace,
        reader: _fakeReader(_registry()),
        fetchRef: PIN,
      }),
      /testnet: canonicalHost 'sepolia' is not a host of the group: ethereum, poly/,
    );
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

const ISSUE = 'https://github.com/zama-ai/protocol-registry-internal/issues/203';

function _withGroups(groups: Record<string, unknown>): string {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-chains-'));
  writeFileSync(join(workspace, NETWORK_GROUPS_CONFIG_FILE), JSON.stringify({ groups }));
  return workspace;
}

test('a host rename exception renames the key, keeps the chain, and says so loudly on every render', async (context: TestContext) => {
  const warnings: string[] = [];
  context.mock.method(console, 'warn', (line: string) => warnings.push(line));
  const devnet = {
    ...GROUPS.devnet,
    hostRenames: {
      poly: {
        to: 'polygon',
        issue: ISSUE,
      },
    },
  };
  const workspace = _withGroups({
    ...GROUPS,
    devnet,
  });
  try {
    const text = await renderChainsConfig({
      workspaceRoot: workspace,
      reader: _fakeReader(_registry()),
      fetchRef: PIN,
    });
    const networks = (JSON.parse(text) as { networks: Record<string, { hosts: Record<string, { id: number }> }> })
      .networks;

    assert.deepEqual(Object.keys(networks['devnet']?.hosts ?? {}), ['ethereum', 'polygon']);
    assert.equal(networks['devnet']?.hosts['polygon']?.id, 137, 'the chain id is read under the registry key');
    assert.deepEqual(Object.keys(networks['testnet']?.hosts ?? {}), ['ethereum', 'poly'], 'other groups untouched');
    assert.equal(warnings.length, 1);
    assert.match(warnings[0] ?? '', /devnet: the registry names host chain 137 'poly'; renamed to 'polygon'/);
    assert.match(warnings[0] ?? '', new RegExp(ISSUE.replaceAll('/', '\\/')));
    assert.match(warnings[0] ?? '', /remove the exception from fhevm-network-groups\.config\.json/);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test('a host rename exception fails once the registry no longer has the key, or when the new key is taken', async (context: TestContext) => {
  context.mock.method(console, 'warn', () => undefined);
  const cases: ReadonlyArray<[Record<string, unknown>, RegExp]> = [
    [
      {
        nowhere: {
          to: 'polygon',
          issue: ISSUE,
        },
      },
      /devnet: the registry has no host 'nowhere' any more: .*issues\/203 may be fixed\. Remove the exception/,
    ],
    [
      {
        poly: {
          to: 'ethereum',
          issue: ISSUE,
        },
      },
      /devnet: cannot rename host 'poly' to 'ethereum': the group already has it/,
    ],
  ];
  for (const [hostRenames, expected] of cases) {
    const workspace = _withGroups({
      ...GROUPS,
      devnet: {
        ...GROUPS.devnet,
        hostRenames,
      },
    });
    try {
      await assert.rejects(
        renderChainsConfig({
          workspaceRoot: workspace,
          reader: _fakeReader(_registry()),
          fetchRef: PIN,
        }),
        expected,
      );
    } finally {
      rmSync(workspace, {
        recursive: true,
        force: true,
      });
    }
  }
});

test('the canonical host is checked against the renamed keys', async (context: TestContext) => {
  context.mock.method(console, 'warn', () => undefined);
  const devnet = {
    ...GROUPS.devnet,
    canonicalHost: 'polygon',
    hostRenames: {
      poly: {
        to: 'polygon',
        issue: ISSUE,
      },
    },
  };
  const workspace = _withGroups({
    ...GROUPS,
    devnet,
  });
  try {
    const text = await renderChainsConfig({
      workspaceRoot: workspace,
      reader: _fakeReader(_registry()),
      fetchRef: PIN,
    });
    assert.equal(
      (JSON.parse(text) as { networks: { devnet: { canonicalHost: string } } }).networks.devnet.canonicalHost,
      'polygon',
    );
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test('check-fhevm-chains-origin: missing file, current file, tampered file', async () => {
  const workspace = _makeWorkspace();
  const reader = _fakeReader(_registry());
  try {
    const missing = await checkFhevmChainsOrigin({
      workspaceRoot: workspace,
      reader,
    });
    assert.match(missing.violations[0]?.message ?? '', /missing/);

    writeFileSync(
      chainsConfigPath(workspace),
      await renderChainsConfig({
        workspaceRoot: workspace,
        reader,
        fetchRef: PIN,
      }),
    );
    assert.deepEqual(
      (
        await checkFhevmChainsOrigin({
          workspaceRoot: workspace,
          reader,
        })
      ).violations,
      [],
    );

    const tampered = (
      await renderChainsConfig({
        workspaceRoot: workspace,
        reader,
        fetchRef: PIN,
      })
    ).replace(_ADDR('a'), _ADDR('0'));
    writeFileSync(chainsConfigPath(workspace), tampered);
    const drifted = await checkFhevmChainsOrigin({
      workspaceRoot: workspace,
      reader,
    });
    assert.match(drifted.violations[0]?.message ?? '', /differs from what the registry's main head/);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test('check-fhevm-chains-origin follows the registry HEAD: address drift is red, unrelated commits stay green', async () => {
  const workspace = _makeWorkspace();
  const head = 'b'.repeat(40);
  try {
    // Synced at PIN, registry moved to `head` with the SAME addresses: current, and the pin may stay old.
    writeFileSync(
      chainsConfigPath(workspace),
      await renderChainsConfig({
        workspaceRoot: workspace,
        reader: _fakeReader(_registry()),
        fetchRef: PIN,
      }),
    );
    const unrelated = await checkFhevmChainsOrigin({
      workspaceRoot: workspace,
      reader: _fakeReader(_registry(), head),
    });
    assert.deepEqual(unrelated.violations, []);

    // Registry moved AND an address changed: red, telling the dev to catch up with --latest.
    const moved = _registry().replace(_ADDR('b'), _ADDR('0'));
    const drifted = await checkFhevmChainsOrigin({
      workspaceRoot: workspace,
      reader: _fakeReader(moved, head),
    });
    assert.match(drifted.violations[0]?.message ?? '', /main head \(bbbbbbbbbbbb\)/);
    assert.match(drifted.violations[0]?.message ?? '', /sync fhevm-chains --latest/);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test('the groups file is validated: unknown group, missing group, bad registry file, bad relayer, bad canonical host', async () => {
  const cases: ReadonlyArray<[Record<string, unknown>, RegExp]> = [
    [
      {
        ...GROUPS,
        staging: GROUPS.devnet,
      },
      /groups\.staging: unknown group/,
    ],
    [
      {
        mainnet: GROUPS.mainnet,
        testnet: GROUPS.testnet,
      },
      /groups: missing group 'devnet'/,
    ],
    [
      {
        ...GROUPS,
        devnet: {
          ...GROUPS.devnet,
          registryFile: 'devnet.json',
        },
      },
      /groups\.devnet\.registryFile/,
    ],
    [
      {
        ...GROUPS,
        devnet: {
          ...GROUPS.devnet,
          relayerUrl: 'relayer',
        },
      },
      /groups\.devnet\.relayerUrl/,
    ],
    [
      {
        ...GROUPS,
        devnet: {
          registryFile: 'dist/devnet.json',
          relayerUrl: 'https://r.example',
        },
      },
      /groups\.devnet\.canonicalHost/,
    ],
    [
      {
        ...GROUPS,
        devnet: {
          ...GROUPS.devnet,
          canonicalHost: 'Ethereum Sepolia',
        },
      },
      /groups\.devnet\.canonicalHost/,
    ],
    [
      {
        ...GROUPS,
        devnet: {
          ...GROUPS.devnet,
          hostRenames: { poly: { to: 'polygon' } },
        },
      },
      /groups\.devnet\.hostRenames\.poly: expected \{ to, issue \}/,
    ],
    [
      {
        ...GROUPS,
        devnet: {
          ...GROUPS.devnet,
          hostRenames: {
            poly: {
              to: 'Polygon',
              issue: 'x',
            },
          },
        },
      },
      /groups\.devnet\.hostRenames\.poly: expected \{ to, issue \}/,
    ],
  ];
  for (const [groups, expected] of cases) {
    const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-chains-'));
    try {
      writeFileSync(join(workspace, NETWORK_GROUPS_CONFIG_FILE), JSON.stringify({ groups }));
      await assert.rejects(
        renderChainsConfig({
          workspaceRoot: workspace,
          reader: _fakeReader(_registry()),
          fetchRef: PIN,
        }),
        expected,
      );
    } finally {
      rmSync(workspace, {
        recursive: true,
        force: true,
      });
    }
  }
});
