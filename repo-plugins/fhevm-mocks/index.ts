import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { RuleDecision } from '../../fhevm-npm/engine/base/checks/vendoring-rules.ts';
import { printReport } from '../../fhevm-npm/engine/base/diagnostics.ts';
import { EXIT_ACTION, EXIT_CHECK } from '../../fhevm-npm/engine/command-metadata.ts';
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
  schemas: {
    directory: 'repo-plugins/fhevm-mocks/schemas',
    files: {
      'cleartext-config.schema.json': 'cleartext-config.json',
    },
  },
  commands: [
    {
      path: ['check', 'cleartext-config'],
      summary: 'Check that files generated from cleartext-config.json are current.',
      description: 'Check that the files built from cleartext-config.json are up to date.',
      needsManifest: true,
      effects: { writes: 'none', network: false },
      exitCodes: EXIT_CHECK,
      enforcedRules: ['NR-90'],
      run: ({ workspaceRoot, manifest, verbosity }) => {
        if (manifest === undefined) throw new Error('check cleartext-config requires a loaded manifest');
        const report = checkCleartextConfig({ workspaceRoot, manifest });
        printReport(report, verbosity);
        if (report.violations.length > 0) process.exitCode = 1;
      },
    },
    {
      path: ['generate', 'cleartext-config'],
      summary: 'Generate all files derived from cleartext-config.json.',
      description: 'Write every file that is built from cleartext-config.json.',
      options: [
        {
          flags: '--check',
          description: 'compare the outputs against the JSON instead of writing them',
          defaultValue: false,
        },
      ],
      effects: { writes: 'local', network: false, flagOverrides: { '--check': { writes: 'none' } } },
      exitCodes: EXIT_ACTION,
      enforcedRules: ['NR-90'],
      requiredOptions: { 'NR-90': { given: ['check'] } },
      run: ({ workspaceRoot, options }) => {
        generateCleartextConfigCommand({ workspaceRoot, check: options['check'] === true });
      },
    },
    {
      path: ['check', 'deployments'],
      summary: 'Check archived deployment records under deployments/.',
      description: 'Check every deployment record under deployments/; with --base, also that none of them changed.',
      options: [
        {
          flags: '--base <ref>',
          description: 'fail if a record folder that exists at the merge base with this ref changed in any way',
        },
      ],
      effects: { writes: 'none', network: false },
      exitCodes: EXIT_CHECK,
      enforcedRules: ['NR-76', 'NR-77', 'NR-78', 'NR-79', 'NR-80', 'NR-81', 'NR-82', 'NR-83', 'NR-84', 'NR-85'],
      requiredOptions: { 'NR-84': { given: ['base'] } },
      run: ({ workspaceRoot, options, verbosity }) => {
        const base = typeof options['base'] === 'string' ? options['base'] : undefined;
        const report = checkDeployments({ workspaceRoot, base });
        printReport(report, verbosity);
        if (report.violations.length > 0) process.exitCode = 1;
      },
    },
  ],
};
