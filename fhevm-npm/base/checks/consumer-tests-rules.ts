import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { loadPackages } from '../npm.ts';
import { validateScripts } from './scripts.ts';
import type { RuleDecision } from './vendoring-rules.ts';

/** Hardhat v2's dedicated `node10` declaration trace test, relative to the workspace root. */
export const HH_V2_NODE10_TRACE_TEST = 'hardhat/v2/plugin/test/node10-cjs-resolution.test.ts';

/**
 * CONSR-01: dev owner `test:consumer` (.1), `consumerTests` format coverage (.2), and registered consumer validity (.3).
 */
export function decideConsr01(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const packages = loadPackages(workspaceRoot, manifest);
  const violations: Violation[] = [];

  for (const v of validateScripts(packages)) {
    const { message } = v;
    if (message.includes("non-empty 'test:consumer' script")) {
      violations.push({ ...v, subRule: 'CONSR-01.1' });
    } else if (
      message.includes('in npm-manifest.json#consumerTests') ||
      message.includes('is not a package in npm-manifest.json')
    ) {
      violations.push({ ...v, subRule: 'CONSR-01.2' });
    } else if (
      message.startsWith('consumer must be ') ||
      message.startsWith('consumer fixture must ') ||
      message.startsWith('consumer of ') ||
      message.startsWith('consumer must directly link ') ||
      message.startsWith('isolated consumer must contain ')
    ) {
      violations.push({ ...v, subRule: 'CONSR-01.3' });
    }
  }

  return { violations, undecided: [] };
}

/**
 * CONSR-02: isolated installation outside the workspace (.1), physical non-symlink candidates (.2), and installing a
 * release set together (.3). All three are runtime invariants exercised by `test-consumer` (not decided offline).
 */
export function decideConsr02(): RuleDecision {
  return {
    violations: [],
    undecided: [
      'CONSR-02.1 and CONSR-02.2 are runtime checks of `./fhevm-npm-cli test-consumer --all --run --ci`',
      'CONSR-02.3 (installing a full release set together) is not decided by a script yet (CONSI-03)',
    ],
  };
}

/**
 * CONSR-03: name resolution (.1) and `nodenext` declaration probe (.2) run inside `test-consumer`; Hardhat v2's
 * dedicated `node10` declaration trace (.3) is verified offline.
 */
export function decideConsr03(workspaceRoot: string): RuleDecision {
  const violations: Violation[] = [];
  const tracePath = join(workspaceRoot, HH_V2_NODE10_TRACE_TEST);
  const hhV2PluginDir = join(workspaceRoot, 'hardhat', 'v2', 'plugin');

  if (existsSync(hhV2PluginDir)) {
    if (!existsSync(tracePath)) {
      violations.push({
        rule: 'package-json',
        subRule: 'CONSR-03.3',
        packageKey: `./${HH_V2_NODE10_TRACE_TEST}`,
        message: 'missing Hardhat v2 node10 declaration trace test',
      });
    } else {
      const content = readFileSync(tracePath, 'utf8');
      if (!content.includes('node10') || !content.includes('traceResolution')) {
        violations.push({
          rule: 'package-json',
          subRule: 'CONSR-03.3',
          packageKey: `./${HH_V2_NODE10_TRACE_TEST}`,
          message: 'must trace declaration resolution under node10 (`traceResolution`)',
        });
      }
    }
  }

  return {
    violations,
    undecided: ['CONSR-03.1 and CONSR-03.2 are runtime checks of `./fhevm-npm-cli test-consumer --all --run --ci`'],
  };
}

/**
 * CONSR-04: consumer tests that share external state run one at a time. `validateScripts` enforces
 * `--test-concurrency=1` on `node --test` consumer fixtures (over-broad per CONSI-05); the prompt judges shared state.
 */
export function decideConsr04(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const packages = loadPackages(workspaceRoot, manifest);
  const violations: Violation[] = [];
  for (const v of validateScripts(packages)) {
    if (v.message.includes('--test-concurrency=1')) {
      violations.push({ ...v, subRule: 'CONSR-04.1' });
    }
  }
  return { violations, undecided: [] };
}
