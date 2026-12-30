import { syncDocVersions } from '../base/doc-versions.ts';

/**
 * Writes, or with `--check` compares, the generated code blocks of the pages of each product (NR-103).
 */
export function syncDocVersionsCommand(input: { readonly workspaceRoot: string; readonly check: boolean }): void {
  const result = syncDocVersions(input);
  if (!input.check) for (const page of result.changed) console.log(`✏️ ${page}`);
  for (const violation of result.violations) console.error(`❌ ${violation}`);
  if (result.violations.length > 0) {
    process.exitCode = 1;
    return;
  }
  console.log('✅ the generated blocks of the pages match their templates.');
}
