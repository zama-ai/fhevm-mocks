import { relative } from 'node:path';

import { syncForgeStdDoc } from '../base/forge-std-doc.ts';

/**
 * Checks the forge-fhevm-std reference against the functions of the sources tagged `@custom:api`, both
 * ways; writes the scaffold of a new tagged function, and records the review of the docs named by
 * `--accept`. Fails on any violation: an untagged API function, an api that does not match the source, a
 * missing description or doc, an api changed since its doc was reviewed, a broken link or example.
 */
export async function syncForgeStdDocCommand(input: {
  readonly workspaceRoot: string;
  readonly check: boolean;
  readonly accept: readonly string[];
}): Promise<void> {
  if (input.check && input.accept.length > 0) {
    console.error('❌ --accept records a review, so it writes: it cannot be combined with --check.');
    process.exitCode = 1;
    return;
  }

  const result = await syncForgeStdDoc(input);
  const where = relative(input.workspaceRoot, result.referenceDirectory);

  if (!input.check) {
    for (const file of result.files) {
      if (file.change !== 'none') console.log(`${file.change === 'create' ? '➕' : '✏️'} ${where}/${file.path}`);
    }
  }
  for (const violation of result.violations) console.error(`❌ ${violation}`);

  if (result.violations.length > 0) {
    process.exitCode = 1;
    return;
  }
  console.log(`✅ ${String(result.files.length)} reference file(s) in ${where} match the sources and are documented.`);
}
