import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  decideDeplr01,
  decideDeplr02,
  decideDeplr03,
  decideDeplr04,
} from '../../fhevm-npm/engine/base/checks/deployments-rules.ts';
import { decideGener04 } from '../../fhevm-npm/engine/base/checks/generations-rules.ts';
import type { RepoRulesPlugin } from '../../fhevm-npm/engine/plugins/contract.ts';

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

/** Repo-local plugin for `fhevm-mocks`: owns cleartext rules (`GENER-04`, `cleartext-config.json`) and `deployments/` (`DEPL`). */
export const fhevmMocksPlugin: RepoRulesPlugin = {
  name: 'fhevm-mocks',
  tier: 'repo',
  books: [{ prefix: 'DEPL', name: 'deployments' }],
  deciders: {
    'GENER-04': (input) => decideGener04(input.workspaceRoot, input.manifest),
    'DEPLR-01': (input) => decideDeplr01(input.workspaceRoot),
    'DEPLR-02': (input) => decideDeplr02(input.workspaceRoot),
    'DEPLR-03': (input) => decideDeplr03(input.workspaceRoot),
    'DEPLR-04': (input) => decideDeplr04(input.workspaceRoot, { base: input.base, git: input.deploymentsGit }),
  },
  celFacts: (workspaceRoot) => {
    const cleartextGenerations = cleartextGenerationsFact(workspaceRoot);
    return cleartextGenerations === undefined ? {} : { cleartextGenerations };
  },
};
