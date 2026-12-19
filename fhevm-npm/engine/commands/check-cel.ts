import { celFacts } from '../base/cel/facts.ts';
import { celEvaluation, readCelRules } from '../base/cel/rules.ts';
import type { CheckCommand } from '../base/command.ts';

/** Evaluate the CEL rules of the workspace manifest: the rules a JSON Schema cannot express. */
export const checkCel: CheckCommand = (context) => {
  const rules = readCelRules(context.workspaceRoot);
  const { violations, undecided } = celEvaluation(rules, celFacts(context.workspaceRoot, context.manifest));
  // A rule not decided makes the whole check not decided (exit 2): its findings and those rules go in the error.
  if (undecided.length > 0) {
    const lines = [
      ...violations.map((violation) => `${violation.packageKey}: ${violation.message}`),
      ...undecided.map((each) => `not decided: ${each.id} (${each.reason})`),
    ];
    throw new Error(lines.map((line) => `check cel: ${line}`).join('\n'));
  }
  return {
    command: 'check cel',
    checkedPackageKeys: Object.keys(context.manifest.packages),
    checkedItemLabel: 'package(s)',
    verboseSuccesses: violations.length === 0 ? rules.map((rule) => `${rule.id}: holds`) : [],
    violations,
  };
};
