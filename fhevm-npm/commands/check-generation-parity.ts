import { inspectGenerationParity } from '../base/checks/generation-parity.ts';
import type { CheckCommand } from '../base/command.ts';

export const checkGenerationParity: CheckCommand = (context) => {
  const inspection = inspectGenerationParity(context.workspaceRoot, context.manifest);
  return {
    command: 'check generation-parity',
    checkedPackageKeys: inspection.checkedKeys,
    checkedItemLabel: 'previous generation(s)',
    verboseSuccesses: inspection.successes,
    // A generation with no pin is a NOTE, not a verbose success: it must be visible on every run, or a green
    // result reads as a comparison that never happened.
    notes: inspection.notes,
    violations: inspection.violations,
  };
};
