import type { VendoredCheckResult } from '../base/checks/vendored.ts';
import type { CommandContext } from '../base/command.ts';
import type { CommandReport, Timing } from '../base/diagnostics.ts';
import { addSpend, emptySpend, validateVendoredPackages, vendoredPackageKeys } from '../base/checks/vendored.ts';

export function checkVendoredOrigin(context: CommandContext, packageSelector?: string): CommandReport {
  const selectors =
    packageSelector === undefined ? vendoredPackageKeys(context.workspaceRoot, context.manifest) : [packageSelector];
  // A dev selector expands to its payload and, when it pins a tree of its own, to itself — so the
  // no-argument walk, which already lists both keys, is deduplicated by the package actually graded.
  const seen = new Set<string>();
  const results = selectors
    .flatMap((selector: string) => validateVendoredPackages(context.workspaceRoot, context.manifest, selector))
    .filter((result: VendoredCheckResult) =>
      seen.has(result.packageKey) ? false : (seen.add(result.packageKey), true),
    );

  return {
    command: 'check vendored-origin',
    checkedPackageKeys: results.map((result: VendoredCheckResult) => result.packageKey),
    checkedItemLabel: 'package(s)',
    verboseSuccesses: results.flatMap((result: VendoredCheckResult) => result.successes),
    violations: results.flatMap((result: VendoredCheckResult) => result.violations),
    timings: _timings(results),
  };
}

/**
 * Per-package wall clock, then the two child processes that account for nearly all of it.
 *
 * The check is subprocess-bound: `git show` and `forge fmt` run once per vendored file, so the call
 * counts matter as much as the totals — they are what a future batching change would reduce.
 */
function _timings(results: readonly VendoredCheckResult[]): readonly Timing[] {
  const total = emptySpend();
  for (const result of results) addSpend(total, result.spend);

  return [
    ...results.map((result: VendoredCheckResult) => ({
      label: result.packageKey,
      milliseconds: result.milliseconds,
    })),
    {
      label: `git show (${String(total.gitCalls)} calls)`,
      milliseconds: total.gitMilliseconds,
    },
    {
      label: `forge fmt (${String(total.formatCalls)} calls)`,
      milliseconds: total.formatMilliseconds,
    },
    {
      label: 'total',
      milliseconds: results.reduce((sum: number, result: VendoredCheckResult) => sum + result.milliseconds, 0),
    },
  ];
}
