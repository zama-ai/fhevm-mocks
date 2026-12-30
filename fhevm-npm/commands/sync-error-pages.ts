import { syncErrorPages } from '../base/error-pages.ts';

/**
 * Writes, or with `--check` compares, the error pages of @fhevm/forge (NR-107).
 */
export function syncErrorPagesCommand(input: { readonly workspaceRoot: string; readonly check: boolean }): void {
  const result = syncErrorPages(input);
  if (!input.check) for (const page of result.changed) console.log(`✏️ ${page}`);
  for (const violation of result.violations) console.error(`❌ ${violation}`);
  if (result.violations.length > 0) {
    process.exitCode = 1;
    return;
  }
  console.log('✅ the error pages match the NatSpec of their sources.');
}
