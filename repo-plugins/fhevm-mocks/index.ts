import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  decideDeplr01,
  decideDeplr02,
  decideDeplr03,
  decideDeplr04,
} from '../../fhevm-npm/base/checks/deployments-rules.ts';
import {
  decideLiver01,
  decideLiver02,
  decideLiver03,
  decideLiver04,
  decideLiver05,
} from '../../fhevm-npm/base/checks/live-chains-rules.ts';
import type { RepoRulesPlugin } from '../../fhevm-npm/plugins/contract.ts';

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type LiveChainHostFact = { readonly name: string; readonly chainId: number };
type LiveChainGroupFact = { readonly group: string; readonly hosts: readonly LiveChainHostFact[] };
type FhetestDeploymentFact = {
  readonly key: string;
  readonly group: string;
  readonly host: string;
  readonly chainId: number;
  readonly deployedAtBlock: number;
  readonly seededAtBlock: number;
};
type ForgeStdForkPinFact = {
  readonly id: string;
  readonly group: string;
  readonly chainId: number;
  readonly block: number;
};
type LiveChainsFacts = {
  readonly chainGroups: readonly LiveChainGroupFact[];
  readonly fhetestDeployments?: readonly FhetestDeploymentFact[];
  readonly forgeStdForkPins?: readonly ForgeStdForkPinFact[];
};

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

  const fhetestPath = join(workspaceRoot, 'fhetest-deployments.json');
  let fhetestDeployments: FhetestDeploymentFact[] | undefined;
  if (existsSync(fhetestPath)) {
    try {
      const fhetestRaw: unknown = JSON.parse(readFileSync(fhetestPath, 'utf8'));
      if (isRecord(fhetestRaw) && isRecord(fhetestRaw.networks)) {
        const entries: FhetestDeploymentFact[] = [];
        let valid = true;
        for (const [group, groupHosts] of Object.entries(fhetestRaw.networks)) {
          if (!isRecord(groupHosts)) {
            valid = false;
            break;
          }
          for (const [host, entry] of Object.entries(groupHosts)) {
            if (
              !isRecord(entry) ||
              typeof entry.chainId !== 'number' ||
              typeof entry.deployedAtBlock !== 'number' ||
              typeof entry.seededAtBlock !== 'number'
            ) {
              valid = false;
              break;
            }
            entries.push({
              key: `${group}.${host}`,
              group,
              host,
              chainId: entry.chainId,
              deployedAtBlock: entry.deployedAtBlock,
              seededAtBlock: entry.seededAtBlock,
            });
          }
          if (!valid) break;
        }
        if (valid) fhetestDeployments = entries;
      }
    } catch {
      // Malformed fhetest-deployments.json is reported by TS.
    }
  }

  const forgeStdForkPins = forgeStdForkPinsFact(workspaceRoot);
  return {
    chainGroups,
    ...(fhetestDeployments === undefined ? {} : { fhetestDeployments }),
    ...(forgeStdForkPins === undefined ? {} : { forgeStdForkPins }),
  };
}

function forgeStdForkPinsFact(workspaceRoot: string): readonly ForgeStdForkPinFact[] | undefined {
  const testsPath = join(workspaceRoot, 'ALL_TESTS.json');
  if (!existsSync(testsPath)) return undefined;
  try {
    const raw: unknown = JSON.parse(readFileSync(testsPath, 'utf8'));
    if (!isRecord(raw)) return undefined;
    const pins: ForgeStdForkPinFact[] = [];
    for (const [id, test] of Object.entries(raw)) {
      if (id === '$schema' || !isRecord(test)) continue;
      if (test.package !== 'forge-fhevm-std' || !Array.isArray(test.chains)) continue;
      for (const chain of test.chains) {
        if (!isRecord(chain) || chain.runtime !== 'forge-fork' || typeof chain.block !== 'number') continue;
        if (typeof chain.fhevm !== 'string' || typeof chain.chainid !== 'number') continue;
        pins.push({ id, group: chain.fhevm, chainId: chain.chainid, block: chain.block });
      }
    }
    return pins;
  } catch {
    return undefined;
  }
}

function cleartextGenerationsFact(workspaceRoot: string): readonly string[] | undefined {
  const filePath = join(workspaceRoot, 'cleartext-config.json');
  if (!existsSync(filePath)) return undefined;
  try {
    const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
    if (!isRecord(parsed) || !isRecord(parsed.appliesTo) || !Array.isArray(parsed.appliesTo.generations)) {
      return undefined;
    }
    const gens = parsed.appliesTo.generations;
    if (!gens.every((item): item is string => typeof item === 'string')) return undefined;
    return gens;
  } catch {
    return undefined;
  }
}

/** Repo-local plugin for `fhevm-mocks`: owns LIVE, DEPL, and FHEVM-specific CEL facts. */
export const fhevmMocksPlugin: RepoRulesPlugin = {
  name: 'fhevm-mocks',
  tier: 'repo',
  books: [
    { prefix: 'LIVE', name: 'live chains' },
    { prefix: 'DEPL', name: 'deployments' },
  ],
  deciders: {
    'LIVER-01': (input) => decideLiver01(input.workspaceRoot, input.liveChains),
    'LIVER-02': (input) => decideLiver02(input.workspaceRoot),
    'LIVER-03': () => decideLiver03(),
    'LIVER-04': (input) => decideLiver04(input.workspaceRoot, input.liveChains),
    'LIVER-05': (input) => decideLiver05(input.workspaceRoot, input.manifest, input.liveChains),
    'DEPLR-01': (input) => decideDeplr01(input.workspaceRoot),
    'DEPLR-02': (input) => decideDeplr02(input.workspaceRoot),
    'DEPLR-03': (input) => decideDeplr03(input.workspaceRoot),
    'DEPLR-04': (input) => decideDeplr04(input.workspaceRoot, { base: input.base, git: input.deploymentsGit }),
  },
  celFacts: (workspaceRoot) => {
    const liveChains = liveChainsFacts(workspaceRoot);
    const cleartextGenerations = cleartextGenerationsFact(workspaceRoot);
    return {
      ...(liveChains === undefined ? {} : { liveChains }),
      ...(cleartextGenerations === undefined ? {} : { cleartextGenerations }),
    };
  },
};
