import type { CheckCommand, CommandContext } from '../base/command.ts';
import type { GeneratedCleartextConfigStatus } from '../base/generate-cleartext-config.ts';
import { relative } from 'node:path';
import { generateCleartextConfig } from '../base/generate-cleartext-config.ts';

/**
 * Checks that every file generated from `cleartext-config.json` is up to date. Writes nothing.
 */
export const checkCleartextConfig: CheckCommand = (context: CommandContext) => {
  // Read-only: every face of sdk/cleartext-config.json is re-rendered in memory and compared against the
  // committed file. The check-* spelling of `generate-cleartext-config --check`, so the audit surface is
  // uniform — same report shape, same exit codes, same verbosity handling as every other check.
  const statuses = generateCleartextConfig({
    workspaceRoot: context.workspaceRoot,
    check: true,
  });
  const faceKey = (path: string): string => `./${relative(context.workspaceRoot, path)}`;

  return {
    command: 'check cleartext-config',
    checkedPackageKeys: statuses.map((output: GeneratedCleartextConfigStatus) => faceKey(output.path)),
    checkedItemLabel: 'generated face(s)',
    violations: statuses
      .filter((output: GeneratedCleartextConfigStatus) => output.status !== 'identical')
      .map((output: GeneratedCleartextConfigStatus) => ({
        rule: 'NR-90',
        packageKey: faceKey(output.path),
        message:
          output.status === 'missing'
            ? `generated face is missing — run \`fhevm-npm generate cleartext-config\` (a step of \`make generate\`)`
            : `generated face differs from sdk/cleartext-config.json — regenerate with ` +
              `\`fhevm-npm generate cleartext-config\` (never edit the face)`,
      })),
  };
};
