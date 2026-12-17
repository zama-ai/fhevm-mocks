import { celFacts } from '../base/cel/facts.ts';
import { celFindings, readCelRules } from '../base/cel/rules.ts';
import type { CheckCommand } from '../base/command.ts';

/** Evaluate the CEL rules of the workspace manifest: the rules a JSON Schema cannot express. */
export const checkCel: CheckCommand = (context) => {
  const rules = readCelRules(context.workspaceRoot);
  const violations = celFindings(rules, celFacts(context.workspaceRoot, context.manifest));
  return {
    command: 'check cel',
    checkedPackageKeys: Object.keys(context.manifest.packages),
    checkedItemLabel: 'package(s)',
    verboseSuccesses: violations.length === 0 ? rules.map((rule) => `${rule.id}: holds`) : [],
    violations,
  };
};
