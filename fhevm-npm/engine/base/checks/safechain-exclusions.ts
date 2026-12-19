// LOCKR-05.2: the default of SAFE_CHAIN_NPM_MINIMUM_PACKAGE_AGE_EXCLUSIONS in the `check-safechain` target of the
// Makefile equals, as a string without quotes and spaces, the value of every workflow that sets it.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Violation } from '../diagnostics.ts';

export const RULE = 'LOCKR-05';
const SUB_RULE = `${RULE}.2`;
const VARIABLE = 'SAFE_CHAIN_NPM_MINIMUM_PACKAGE_AGE_EXCLUSIONS';

/** A value without its quotes and spaces. */
function normal(value: string): string {
  return value.replace(/['"\s]/g, '');
}

/** The default list of the `check-safechain` target, or undefined when the Makefile sets none. */
export function makefileExclusions(workspaceRoot: string): string | undefined {
  const file = join(workspaceRoot, 'Makefile');
  if (!existsSync(file)) return undefined;
  const pattern = new RegExp(`^check-safechain:\\s*export\\s+${VARIABLE}\\s*\\?=\\s*(.*)$`);
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const value = pattern.exec(line)?.[1];
    if (value !== undefined) return normal(value);
  }
  return undefined;
}

/** The folder of the workflows: `.github/workflows/` under the workspace root, as DISTR-06 reads it. */
function workflowsFolder(workspaceRoot: string): string {
  return join(workspaceRoot, '.github', 'workflows');
}

/** Each value a workflow gives the variable: the workflow file, its line, and the value. */
export function workflowExclusions(
  workspaceRoot: string,
): readonly { readonly file: string; readonly line: number; readonly value: string }[] {
  const folder = workflowsFolder(workspaceRoot);
  if (!existsSync(folder)) return [];
  const pattern = new RegExp(`^\\s*${VARIABLE}:\\s*(.*?)\\s*(?:#.*)?$`);
  return readdirSync(folder)
    .filter((name) => /\.ya?ml$/.test(name))
    .sort()
    .flatMap((name) =>
      readFileSync(join(folder, name), 'utf8')
        .split('\n')
        .flatMap((text, index) => {
          const value = pattern.exec(text)?.[1];
          return value === undefined
            ? []
            : [{ file: `.github/workflows/${name}`, line: index + 1, value: normal(value) }];
        }),
    );
}

/**
 * One LOCKR-05.2 finding for each workflow value that differs from the Makefile default, and one when the Makefile
 * sets no default while some workflow sets the variable.
 */
export function safechainExclusionViolations(workspaceRoot: string): readonly Violation[] {
  const expected = makefileExclusions(workspaceRoot);
  const values = workflowExclusions(workspaceRoot);
  if (expected === undefined) {
    return values.length === 0
      ? []
      : [
          {
            rule: RULE,
            subRule: SUB_RULE,
            packageKey: './Makefile',
            message: `the check-safechain target sets no default ${VARIABLE}, which ${String(values.length)} workflow line(s) set`,
          },
        ];
  }
  return values
    .filter((value) => value.value !== expected)
    .map((value) => ({
      rule: RULE,
      subRule: SUB_RULE,
      packageKey: `${value.file}:${String(value.line)}`,
      message: `${VARIABLE} is '${value.value}', the Makefile default is '${expected}': make them the same`,
    }));
}
