import type { GeneratedCleartextConfigStatus } from '../base/generate-cleartext-config.ts';
import { generateCleartextConfig } from '../base/generate-cleartext-config.ts';
import { relativeOrDot } from '../base/paths.ts';

export function generateCleartextConfigCommand(options: {
  readonly workspaceRoot: string;
  readonly check: boolean;
}): void {
  const statuses = generateCleartextConfig(options);
  const display = (path: string): string => relativeOrDot(process.cwd(), path);

  if (!options.check) {
    for (const output of statuses) console.log(`✅ Generated ${display(output.path)}`);
    return;
  }

  const stale = statuses.filter((output: GeneratedCleartextConfigStatus) => output.status !== 'identical');
  if (stale.length > 0) {
    for (const output of stale) console.error(`❌ ${display(output.path)} (${output.status})`);
    throw new Error('Generated cleartext-config faces do not match sdk/cleartext-config.json');
  }
  for (const output of statuses) console.log(`✅ ${display(output.path)} matches sdk/cleartext-config.json`);
}
