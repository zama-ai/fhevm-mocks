import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { type CelInput, isCelError, run } from '@bufbuild/cel';
import type { TopologySubRuleId, Violation, ViolationTag } from '../diagnostics.ts';

/** The index of the CEL rules, relative to the workspace root; `check json-schemas` validates it. */
export const CEL_RULES_FILE = join('fhevm-npm', 'cel', 'npm-manifest.rules.json');

/** The rule books, relative to the workspace root: each rule's expression is `<book>/checks/<id>.cel`. */
const RULE_BOOKS = 'rules';

/** One rule: the entry keys `expr` returns break it, each a finding that says `message`. */
export type CelRule = {
  readonly id: string;
  readonly message: string;
  readonly expr: string;
};

type Facts = Readonly<Record<string, unknown>>;

/**
 * Each rule of the index with its expression, read from `rules/<book>/checks/<id>.cel`, the checks folder of the
 * book that holds the rule. A rule without its file, a rule with two, or a `.cel` file that no rule names throws: a
 * rule that silently never runs would pass.
 */
export function readCelRules(workspaceRoot: string): readonly CelRule[] {
  const index = JSON.parse(readFileSync(join(workspaceRoot, CEL_RULES_FILE), 'utf8')) as {
    rules: { id: string; message: string }[];
  };
  const files = celFiles(workspaceRoot);
  const named = new Set(index.rules.map((rule) => `${rule.id}.cel`));
  const orphans = files.filter((file) => !named.has(basename(file)));
  if (orphans.length > 0) throw new Error(`no rule of ${CEL_RULES_FILE} names ${orphans.join(', ')}`);

  return index.rules.map((rule) => {
    const matches = files.filter((file) => basename(file) === `${rule.id}.cel`);
    if (matches.length !== 1) {
      throw new Error(
        `${rule.id}: needs exactly one ${RULE_BOOKS}/<book>/checks/${rule.id}.cel, found ${String(matches.length)}`,
      );
    }
    return { ...rule, expr: readFileSync(join(workspaceRoot, matches[0]!), 'utf8') };
  });
}

/** Every `.cel` file of a checks folder of a rule book, relative to the workspace root. */
function celFiles(workspaceRoot: string): readonly string[] {
  const books = join(workspaceRoot, RULE_BOOKS);
  if (!existsSync(books)) return [];
  return readdirSync(books, { withFileTypes: true })
    .filter((book) => book.isDirectory() && existsSync(join(books, book.name, 'checks')))
    .flatMap((book) =>
      readdirSync(join(books, book.name, 'checks'))
        .filter((file) => file.endsWith('.cel'))
        .map((file) => join(RULE_BOOKS, book.name, 'checks', file)),
    )
    .sort();
}

/**
 * The findings of every rule over `facts`: one per entry key a rule returns. A rule that cannot be evaluated, or that
 * returns anything but a list of strings, throws: the check is not decided (exit 2), never silently passed.
 */
export function celFindings(rules: readonly CelRule[], facts: Facts): readonly Violation[] {
  return rules.flatMap((rule) => {
    const keys = evaluate(rule, facts);
    const tag: ViolationTag = /^NR-/.test(rule.id) ? (rule.id as ViolationTag) : 'cel';
    const subRule = /^TOPOR-/.test(rule.id) ? (rule.id as TopologySubRuleId) : undefined;
    return keys.map((key) => ({
      rule: tag,
      ...(subRule === undefined ? {} : { subRule }),
      packageKey: key,
      message: `${rule.id}: ${rule.message}`,
    }));
  });
}

function evaluate(rule: CelRule, facts: Facts): readonly string[] {
  const result: unknown = run(rule.expr, { self: toCel(facts) });
  if (isCelError(result)) throw new Error(`${rule.id}: the CEL rule cannot be evaluated: ${result.message}`);
  if (result === null || typeof result !== 'object' || !(Symbol.iterator in result)) {
    throw new Error(`${rule.id}: the CEL rule returns ${String(result)}, not a list of entry keys`);
  }
  const keys = [...(result as Iterable<unknown>)];
  if (!keys.every((key) => typeof key === 'string')) {
    throw new Error(`${rule.id}: the CEL rule returns a list that holds something other than entry keys`);
  }
  return keys as string[];
}

/** JSON as CEL's documented input: an object becomes a `Map`, the type CEL reads as a map. */
function toCel(value: unknown): CelInput {
  if (Array.isArray(value)) return value.map(toCel);
  if (value !== null && typeof value === 'object') {
    return new Map(Object.entries(value).map(([key, entry]) => [key, toCel(entry)]));
  }
  return value as CelInput;
}
