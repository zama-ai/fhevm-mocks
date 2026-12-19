import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { decideLiver01, decideLiver02, decideLiver05 } from '../../base/checks/live-chains-rules.ts';
import type { RepoRulesPlugin } from '../contract.ts';

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type LiveChainHostFact = { readonly name: string; readonly chainId: number };
type LiveChainGroupFact = { readonly group: string; readonly hosts: readonly LiveChainHostFact[] };
type LiveChainsFacts = { readonly chainGroups: readonly LiveChainGroupFact[] };

function liveChainsFacts(workspaceRoot: string): LiveChainsFacts | undefined {
  const chainsPath = join(workspaceRoot, 'fhevm-chains.config.json');
  if (!existsSync(chainsPath)) return undefined;
  let chainsRaw: unknown;
  try {
    chainsRaw = JSON.parse(readFileSync(chainsPath, 'utf8'));
  } catch {
    return undefined;
  }
  if (!isRecord(chainsRaw) || !isRecord(chainsRaw.networks)) return undefined;

  const chainGroups: LiveChainGroupFact[] = [];
  for (const [group, network] of Object.entries(chainsRaw.networks)) {
    if (!isRecord(network) || !isRecord(network.hosts)) return undefined;
    const hosts: LiveChainHostFact[] = [];
    for (const [name, host] of Object.entries(network.hosts)) {
      if (!isRecord(host) || typeof host.id !== 'number' || !Number.isInteger(host.id)) return undefined;
      hosts.push({ name, chainId: host.id });
    }
    chainGroups.push({ group, hosts });
  }

  return { chainGroups };
}

/**
 * Built-in FHEVM Live Chains plugin: pure FHEVM host-contract address recovery and live host contract version checks.
 */
export const liveChainsPlugin: RepoRulesPlugin = {
  name: 'live-chains',
  tier: 'builtin',
  books: [{ prefix: 'LIVE', name: 'live chains' }],
  deciders: {
    'LIVER-01': (input) => decideLiver01(input.workspaceRoot, input.liveChains),
    'LIVER-02': (input) => decideLiver02(input.workspaceRoot),
    'LIVER-05': (input) => decideLiver05(input.workspaceRoot, input.manifest, input.liveChains),
  },
  celFacts: (workspaceRoot) => {
    const liveChains = liveChainsFacts(workspaceRoot);
    return liveChains === undefined ? {} : { liveChains };
  },
};
