import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { decideLiver03, decideLiver04 } from '../../base/checks/live-chains-rules.ts';
import type { RepoRulesPlugin } from '../contract.ts';

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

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
type FhetestFacts = {
  readonly deployments: readonly FhetestDeploymentFact[];
  readonly forkPins?: readonly ForgeStdForkPinFact[];
};

function fhetestFacts(workspaceRoot: string): FhetestFacts | undefined {
  const fhetestPath = join(workspaceRoot, 'fhetest-deployments.json');
  if (!existsSync(fhetestPath)) return undefined;
  let fhetestRaw: unknown;
  try {
    fhetestRaw = JSON.parse(readFileSync(fhetestPath, 'utf8'));
  } catch {
    return undefined;
  }
  if (!isRecord(fhetestRaw) || !isRecord(fhetestRaw.networks)) return undefined;

  const deployments: FhetestDeploymentFact[] = [];
  for (const [group, groupHosts] of Object.entries(fhetestRaw.networks)) {
    if (!isRecord(groupHosts)) return undefined;
    for (const [host, entry] of Object.entries(groupHosts)) {
      if (
        !isRecord(entry) ||
        typeof entry.chainId !== 'number' ||
        typeof entry.deployedAtBlock !== 'number' ||
        typeof entry.seededAtBlock !== 'number'
      ) {
        return undefined;
      }
      deployments.push({
        key: `${group}.${host}`,
        group,
        host,
        chainId: entry.chainId,
        deployedAtBlock: entry.deployedAtBlock,
        seededAtBlock: entry.seededAtBlock,
      });
    }
  }

  const forkPins = forgeStdForkPinsFact(workspaceRoot);
  return {
    deployments,
    ...(forkPins === undefined ? {} : { forkPins }),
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

/**
 * Built-in FHETest.sol plugin: manages general-purpose FHETest.sol deployments (`fhetest-deployments.json`),
 * fork block pins, and on-chain FHETest proof (`LIVER-03`, `LIVER-04`).
 */
export const fhetestPlugin: RepoRulesPlugin = {
  name: 'fhetest',
  tier: 'builtin',
  deciders: {
    'LIVER-03': () => decideLiver03(),
    'LIVER-04': (input) => decideLiver04(input.workspaceRoot, input.liveChains),
  },
  celFacts: (workspaceRoot) => {
    const fhetest = fhetestFacts(workspaceRoot);
    return fhetest === undefined ? {} : { fhetest };
  },
};
