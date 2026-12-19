// LOCKR-04.3: every Makefile target that runs `npm install` or `npm ci` in a TOPOD-04 installation root, without
// `--package-lock-only`, runs `check installed-optionals` after it, and fails when that check fails.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';

export const RULE = 'LOCKR-04';
const SUB_RULE = `${RULE}.3`;

/** One recipe line of a target: what it runs, after `make` expands the variables this check knows. */
type Recipe = { readonly target: string; readonly line: number; readonly text: string };

/** The `NAME := value` (or `=`, `?=`) assignments at the top level of a Makefile. */
function assignments(lines: readonly string[]): ReadonlyMap<string, string> {
  const values = new Map<string, string>();
  for (const line of lines) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*(?::=|\?=|=)\s*(.*)$/.exec(line);
    if (match?.[1] !== undefined) values.set(match[1], (match[2] ?? '').trim());
  }
  return values;
}

/** The recipe lines of each target: the tab-indented lines after a `target:` line. */
function recipes(lines: readonly string[], values: ReadonlyMap<string, string>): readonly Recipe[] {
  const out: Recipe[] = [];
  let target: string | undefined;
  lines.forEach((raw, index) => {
    if (raw.startsWith('\t')) {
      if (target === undefined) return;
      const text = raw
        .slice(1)
        .replace(/\$\(([A-Za-z_][A-Za-z0-9_]*)\)/g, (whole, name: string) => values.get(name) ?? whole);
      out.push({ target, line: index + 1, text });
      return;
    }
    // A blank line or a comment keeps the recipe going; a `target:` line starts one; any other line ends it.
    if (raw.trim() === '' || raw.startsWith('#')) return;
    target = /^([A-Za-z0-9_.-]+)\s*:(?!=)/.exec(raw)?.[1];
  });
  return out;
}

/** The folder an npm install of a recipe line runs in, relative to the root, or undefined when it installs nothing. */
function installFolder(text: string): string | undefined {
  const command = text.replace(/^[@+-]+/, '').trim();
  const match = /^npm(?:\s+--prefix\s+(\S+))?\s+(install|ci|i)\b(.*)$/.exec(command);
  if (match === undefined || match === null) return undefined;
  if (/--package-lock-only\b/.test(match[3] ?? '')) return undefined;
  return match[1] ?? '.';
}

/** True for a recipe line that runs `check installed-optionals` and lets its failure stop make. */
function runsTheCheck(text: string): boolean {
  if (!/\bcheck installed-optionals\b/.test(text)) return false;
  return !text.startsWith('-') && !/\|\|\s*true\b/.test(text);
}

/** The manifest key of a folder relative to the root. */
function keyOf(folder: string): string {
  const clean = folder.replace(/^\.\//, '').replace(/\/$/, '');
  return clean === '' || clean === '.' ? '.' : `./${clean}`;
}

/**
 * One LOCKR-04.3 finding for each Makefile target that installs an installation root and does not run
 * `check installed-optionals` after its last such install.
 */
export function makefileInstallViolations(workspaceRoot: string, manifest: NpmManifest): readonly Violation[] {
  const file = join(workspaceRoot, 'Makefile');
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, 'utf8').split('\n');
  const byTarget = new Map<string, Recipe[]>();
  for (const recipe of recipes(lines, assignments(lines))) {
    byTarget.set(recipe.target, [...(byTarget.get(recipe.target) ?? []), recipe]);
  }
  const violations: Violation[] = [];
  for (const [target, steps] of byTarget) {
    const installs = steps.filter((step) => {
      const folder = installFolder(step.text);
      return folder !== undefined && manifest.packages[keyOf(folder)]?.kind === 'workspace-root';
    });
    const last = installs.at(-1);
    if (last === undefined) continue;
    if (steps.some((step) => step.line > last.line && runsTheCheck(step.text))) continue;
    violations.push({
      rule: RULE,
      subRule: SUB_RULE,
      packageKey: `./Makefile:${String(last.line)}`,
      message:
        `target '${target}' installs ${installs.map((step) => keyOf(installFolder(step.text) ?? '.')).join(', ')} ` +
        `and runs no './fhevm-npm-cli check installed-optionals' after it: add it as the next recipe line`,
    });
  }
  return violations;
}
