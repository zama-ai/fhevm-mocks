import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import type { ForgeConfigReader } from '../forge-config.ts';
import { loadPackages } from '../npm.ts';
import { packageDirectory, toolRoot } from '../paths.ts';
import { gitVisibleFiles } from '../repository.ts';
import { type ForgeVersionReader, inspectFoundry } from './foundry.ts';
import { generationFamilies } from './generations.ts';
import { inspectLintPolicy } from './lint-policy.ts';
import {
  validateConfigContainment,
  validateEslintConfigs,
  validateEslintLayoutModules,
  validatePrettierConfigs,
  validateScripts,
} from './scripts.ts';
import { inspectTestPorts } from './test-ports.ts';
import { inspectTscMode } from './tsc-mode.ts';
import { inspectTsconfigPaths } from './tsconfig-paths.ts';
import type { RuleDecision } from './vendoring-rules.ts';

/**
 * TOOLR-01: owned tsconfig local paths exist (.1) and `tsc` mode matches tsconfig shape (.2).
 */
export function decideToolr01(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const violations: Violation[] = [
    ...inspectTsconfigPaths(workspaceRoot, manifest).violations.map((v): Violation => ({
      ...v,
      subRule: 'TOOLR-01.1',
    })),
    ...inspectTscMode(workspaceRoot, manifest).violations.map((v): Violation => ({ ...v, subRule: 'TOOLR-01.2' })),
  ];
  return { violations, undecided: [] };
}

/**
 * TOOLR-02: single Foundry version pin (.1), `forge:*` scripts for packages owning Solidity (.2), `foundry.toml`
 * presence and `extends` (.3), and effective `[fmt]` policy (.4).
 */
export function decideToolr02(
  workspaceRoot: string,
  manifest: NpmManifest,
  readForgeVersion?: ForgeVersionReader,
  readForgeConfig?: ForgeConfigReader,
): RuleDecision {
  const violations: Violation[] = [];

  for (const v of inspectFoundry(workspaceRoot, manifest, readForgeVersion, readForgeConfig).violations) {
    const { message } = v;
    if (
      message.includes('foundry.version') ||
      message.includes('installed forge') ||
      message.includes('remove this file')
    ) {
      violations.push({ ...v, subRule: 'TOOLR-02.1' });
    } else if (message.includes("effective '[fmt].") || message.includes('effective Forge configuration')) {
      violations.push({ ...v, subRule: 'TOOLR-02.4' });
    } else {
      violations.push({ ...v, subRule: 'TOOLR-02.3' });
    }
  }

  for (const v of validateScripts(loadPackages(workspaceRoot, manifest))) {
    if (v.rule === 'forge-scripts') {
      violations.push({ ...v, subRule: 'TOOLR-02.2' });
    }
  }

  return { violations, undecided: [] };
}

/**
 * TOOLR-03: common hygiene scripts (.1), `compile` and `build` sweep (.2), `generate`/`clean:generated` round trip
 * (.3), and `clean` artifact deletion (.4).
 */
export function decideToolr03(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const violations: Violation[] = [];

  for (const v of validateScripts(loadPackages(workspaceRoot, manifest))) {
    const { message } = v;
    if (
      message.includes("non-empty 'fmt' script") ||
      message.includes("non-empty 'fmt:check' script") ||
      message.includes("non-empty 'lint' script") ||
      message.includes("non-empty 'prettier:check' script") ||
      message.includes("non-empty 'prettier:write' script") ||
      message.startsWith("'fmt' does not reach ") ||
      message.startsWith("'fmt:check' does not reach ")
    ) {
      violations.push({ ...v, subRule: 'TOOLR-03.1' });
    } else if (message.includes("non-empty 'compile' script") || message.startsWith("'build' is the fmt:check")) {
      violations.push({ ...v, subRule: 'TOOLR-03.2' });
    } else if (
      message.includes("non-empty 'generate' script") ||
      message.includes("non-empty 'clean:generated' script") ||
      message.includes('an aggregate over nothing is dead wiring') ||
      message.includes("is not reachable from 'generate'") ||
      message.includes('does not delete export-manifest output')
    ) {
      violations.push({ ...v, subRule: 'TOOLR-03.3' });
    } else if (message.includes("non-empty 'clean' script") || message.startsWith("'clean' must delete ")) {
      violations.push({ ...v, subRule: 'TOOLR-03.4' });
    }
  }

  return { violations, undecided: [] };
}

/**
 * TOOLR-04: Prettier excludes Solidity (.1), workspace Prettier config (.2), portable config containment (.3),
 * ESLint entry and base config (.4), and shared ESLint layout modules (.5).
 */
export function decideToolr04(
  workspaceRoot: string,
  manifest: NpmManifest,
  visibleFiles?: readonly string[],
): RuleDecision {
  const packages = loadPackages(workspaceRoot, manifest);
  const excludedRoots = [
    toolRoot,
    ...(manifest.inventory?.exclude ?? []).map((key) => packageDirectory(workspaceRoot, key)),
  ];

  const violations: Violation[] = [];

  for (const v of validateScripts(packages)) {
    if (v.message.includes('must not target Solidity')) {
      violations.push({ ...v, subRule: 'TOOLR-04.1' });
    }
  }

  for (const v of validatePrettierConfigs(workspaceRoot, packages)) {
    const subRule = v.message.includes('must not load a Solidity Prettier plugin') ? 'TOOLR-04.1' : 'TOOLR-04.2';
    violations.push({ ...v, subRule });
  }

  for (const v of validateConfigContainment(packages)) {
    violations.push({ ...v, subRule: 'TOOLR-04.3' });
  }

  for (const v of validateEslintConfigs(packages)) {
    violations.push({ ...v, subRule: 'TOOLR-04.4' });
  }

  for (const v of validateEslintLayoutModules({
    workspaceRoot,
    packages,
    visibleFiles: visibleFiles ?? gitVisibleFiles(workspaceRoot),
    excludedRoots,
  })) {
    violations.push({ ...v, subRule: 'TOOLR-04.5' });
  }

  return { violations, undecided: [] };
}

/**
 * TOOLR-05: no Solhint config files (.1), package.json mentions (.2), installed binaries (.3), or directives in
 * owned Solidity (.4).
 */
export function decideToolr05(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const violations: Violation[] = [];

  for (const v of inspectLintPolicy(workspaceRoot, manifest).violations) {
    const { message } = v;
    if (message.includes('forbidden Solidity-linter configuration')) {
      violations.push({ ...v, subRule: 'TOOLR-05.1' });
    } else if (message.includes('package.json contains the banned Solidity linter')) {
      violations.push({ ...v, subRule: 'TOOLR-05.2' });
    } else if (message.includes('installed banned Solidity-linter binary')) {
      violations.push({ ...v, subRule: 'TOOLR-05.3' });
    } else {
      violations.push({ ...v, subRule: 'TOOLR-05.4' });
    }
  }

  return { violations, undecided: [] };
}

/**
 * TOOLR-06: test-ports.config.json groups (.1), ranges and ordering (.2), `shared` and `foundry/forge-fhevm-std`
 * bindings (.3), current-generation `testPort()` usage (.4), and frozen previous-generation parity (.5).
 */
export function decideToolr06(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const previousGroups = generationFamilies(manifest).flatMap((family) =>
    family.previous === undefined ? [] : [family.previous.replace(/^\.\//, '')],
  );
  const violations: Violation[] = [];

  for (const v of inspectTestPorts(workspaceRoot, manifest).violations) {
    const { message } = v;
    if (
      message.includes('the file does not exist') ||
      message.includes('not valid JSON') ||
      message.includes('the file must hold') ||
      message.includes('is missing: its tests have no port') ||
      message.includes('has no owner:')
    ) {
      violations.push({ ...v, subRule: 'TOOLR-06.1' });
    } else if (
      message.includes('has an empty range') ||
      message.includes('ranges never overlap') ||
      message.includes('outside the range') ||
      message.includes('not above') ||
      message.includes('fills its range from the first port')
    ) {
      violations.push({ ...v, subRule: 'TOOLR-06.2' });
    } else if (
      message.includes('ANVIL_PORT') ||
      message.includes("group 'shared'") ||
      message.includes('with-anvil.sh') ||
      message.includes("group 'foundry/forge-fhevm-std'")
    ) {
      violations.push({ ...v, subRule: 'TOOLR-06.3' });
    } else if (
      message.includes('This generation is frozen') ||
      message.includes('is used by no test of') ||
      message.includes('found no port under') ||
      previousGroups.some((group) => message.includes(`group '${group}'`))
    ) {
      violations.push({ ...v, subRule: 'TOOLR-06.5' });
    } else {
      violations.push({ ...v, subRule: 'TOOLR-06.4' });
    }
  }

  return { violations, undecided: [] };
}
