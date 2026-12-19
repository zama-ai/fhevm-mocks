import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { RuleDecision } from '../../fhevm-npm/engine/base/checks/vendoring-rules.ts';
import { printReport } from '../../fhevm-npm/engine/base/diagnostics.ts';
import type { NpmManifest } from '../../fhevm-npm/engine/manifest.ts';
import type { RepoRulesPlugin } from '../../fhevm-npm/engine/plugins/contract.ts';
import { checkCleartextConfig } from './check-cleartext-config.ts';
import { checkDeployments } from './check-deployments.ts';
import { decideDeplr01, decideDeplr02, decideDeplr03, decideDeplr04 } from './deployments-rules.ts';
import { generateCleartextConfigCommand } from './generate-cleartext-config-command.ts';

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

/** GENER-04: `check cleartext-config` decides .1, rendering every face and comparing it; nothing decides .2 (GENEI-14). */
export function decideGener04(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  return {
    violations: checkCleartextConfig({ workspaceRoot, manifest }).violations.map((violation) => ({
      ...violation,
      subRule: 'GENER-04.1' as const,
    })),
    undecided: ['GENER-04.2 is not decided: no check reads the files outside the cleartext faces (GENEI-14)'],
  };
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
  checkCommands: {
    'cleartext-config': checkCleartextConfig,
  },
  schemas: {
    directory: 'repo-plugins/fhevm-mocks/schemas',
    files: {
      'cleartext-config.schema.json': 'cleartext-config.json',
    },
  },
  cliCommands: {
    'check-deployments': ({ workspaceRoot, base, verbosity }) => {
      const report = checkDeployments({ workspaceRoot, base });
      printReport(report, verbosity);
      if (report.violations.length > 0) process.exitCode = 1;
    },
    'generate-cleartext-config': ({ workspaceRoot, check }) => {
      generateCleartextConfigCommand({ workspaceRoot, check: check ?? false });
    },
  },
};
