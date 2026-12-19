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
 * CONSR-01: `test:consumer` presence (.1), module-format coverage & key existence (.2), and consumer shape/format/link
 * (.3) are decided by CONSR-01.1..01.3.cel; this decides isolated consumer lockfile presence (.3).
 */
export function decideConsr01(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const packages = loadPackages(workspaceRoot, manifest);
  const violations: Violation[] = [];

  for (const v of validateScripts(packages)) {
    if (v.message.startsWith('isolated consumer must contain ')) {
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
 * CONSR-03: name resolution (.1) and `nodenext` declaration probe (.2) run inside `test-consumer`; dedicated
 * module-resolution declaration traces listed in `npm-manifest.json#consumerTests.resolutionProbes` (.3) are verified
 * offline.
 */
export function decideConsr03(workspaceRoot: string, manifest?: NpmManifest): RuleDecision {
  const violations: Violation[] = [];
  const probes = manifest?.consumerTests?.resolutionProbes ?? [
    { package: './hardhat/v2/plugin', moduleResolution: 'node10', testFile: 'test/node10-cjs-resolution.test.ts' },
  ];

  for (const probe of probes) {
    const pkgRel = probe.package.replace(/^\.\//, '');
    const pkgDir = join(workspaceRoot, pkgRel);
    if (!existsSync(pkgDir)) continue;
    const relTestPath = `${pkgRel}/${probe.testFile}`;
    const tracePath = join(workspaceRoot, relTestPath);
    if (!existsSync(tracePath)) {
      violations.push({
        rule: 'package-json',
        subRule: 'CONSR-03.3',
        packageKey: `./${relTestPath}`,
        message: `missing ${probe.moduleResolution} declaration trace test`,
      });
    } else {
      const content = readFileSync(tracePath, 'utf8');
      if (!content.includes(probe.moduleResolution) || !content.includes('traceResolution')) {
        violations.push({
          rule: 'package-json',
          subRule: 'CONSR-03.3',
          packageKey: `./${relTestPath}`,
          message: `must trace declaration resolution under ${probe.moduleResolution} (\`traceResolution\`)`,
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
