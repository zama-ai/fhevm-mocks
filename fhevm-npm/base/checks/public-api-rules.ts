import type { Violation } from '../diagnostics.ts';
import { syncForgeStdDoc } from '../forge-std-doc.ts';
import type { RuleDecision } from './vendoring-rules.ts';

type ForgeStdDocRunner = (input: {
  readonly workspaceRoot: string;
  readonly check: boolean;
  readonly accept: readonly string[];
}) => Promise<{
  readonly referenceDirectory: string;
  readonly files: readonly unknown[];
  readonly violations: readonly string[];
}>;

const EXAMPLE_VIOLATION = /\b(example|region)\b/i;

function toViolation(subRule: 'PUBAPIR-01.1' | 'PUBAPIR-02.1', line: string): Violation {
  const colon = line.indexOf(': ');
  const packageKey =
    colon > 0 && !line.slice(0, colon).includes(' ')
      ? `./${line.slice(0, colon).replace(/^\.\//, '')}`
      : './foundry/forge-fhevm-std/reference';
  const message = colon > 0 && !line.slice(0, colon).includes(' ') ? line.slice(colon + 2) : line;
  return { rule: 'package-json', subRule, packageKey, message };
}

/**
 * PUBAPIR-01: site-agnostic API reference parity, non-empty docs, `doc.reviewedApi`, and `groups.json` (.1).
 * `@fhevm/hardhat-plugin-v3` has no reference or check yet (PUBAPII-01).
 */
export async function decidePubapir01(
  workspaceRoot: string,
  runSync: ForgeStdDocRunner = syncForgeStdDoc,
): Promise<RuleDecision> {
  const result = await runSync({ workspaceRoot, check: true, accept: [] });
  const violations = result.violations
    .filter((line) => !EXAMPLE_VIOLATION.test(line))
    .map((line) => toViolation('PUBAPIR-01.1', line));
  return {
    violations,
    undecided: ['@fhevm/hardhat-plugin-v3 has no API reference or parity check yet (PUBAPII-01)'],
  };
}

/**
 * PUBAPIR-02: reference examples are runnable test regions that call or name the documented API item (.1).
 */
export async function decidePubapir02(
  workspaceRoot: string,
  runSync: ForgeStdDocRunner = syncForgeStdDoc,
): Promise<RuleDecision> {
  const result = await runSync({ workspaceRoot, check: true, accept: [] });
  const violations = result.violations
    .filter((line) => EXAMPLE_VIOLATION.test(line))
    .map((line) => toViolation('PUBAPIR-02.1', line));
  return { violations, undecided: [] };
}
