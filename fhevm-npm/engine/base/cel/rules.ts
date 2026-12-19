import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { type CelInput, isCelError, run } from '@bufbuild/cel';
import { strings } from '@bufbuild/cel/ext';
import type { SubRuleId, Violation, ViolationTag } from '../diagnostics.ts';
import { toolDirName } from '../paths.ts';

/** The index of the CEL rules, relative to the workspace root; `check json-schemas` validates it. */
export const CEL_RULES_FILE = join(toolDirName, 'engine', 'cel', 'npm-manifest.rules.json');

/** The rule book roots, relative to the workspace root: each rule's expression is `<root>/<book>/checks/<id>.cel`. */
const RULE_BOOKS_ROOTS: readonly string[] = ['rules', join(toolDirName, 'rules')];

/** A sub-rule of any rule book, as TOPOR-05.6 (the head may be R alone): the ID `check --rule` reports a finding under. */
const SUB_RULE_ID = /^[A-Z]*R-\d{2}[a-z]?\.\d+$/;

/**
 * One rule: the entries `expr` returns break it, each a finding that says `message`. An item is an entry key, or a
 * `[key, detail]` pair whose detail the finding adds in brackets.
 */
export type CelRule = {
  readonly id: string;
  /** The fhevm-npm rule a finding is reported under, when it is not `id`. */
  readonly tag?: string;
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
    rules: { id: string; tag?: string; message: string }[];
  };
  const files = celFiles(workspaceRoot);
  const named = new Set(index.rules.map((rule) => `${rule.id}.cel`));
  const orphans = files.filter((file) => !named.has(basename(file)));
  if (orphans.length > 0) throw new Error(`no rule of ${CEL_RULES_FILE} names ${orphans.join(', ')}`);

  return index.rules.map((rule) => {
    const matches = files.filter((file) => basename(file) === `${rule.id}.cel`);
    if (matches.length !== 1) {
      throw new Error(
        `${rule.id}: needs exactly one <book>/checks/${rule.id}.cel under ${RULE_BOOKS_ROOTS.join(' or ')}, found ${String(matches.length)}`,
      );
    }
    return { ...rule, expr: readFileSync(join(workspaceRoot, matches[0]!), 'utf8') };
  });
}

/** Every `.cel` file of a checks folder of a rule book, relative to the workspace root. */
function celFiles(workspaceRoot: string): readonly string[] {
  return RULE_BOOKS_ROOTS.flatMap((rootRel) => {
    const books = join(workspaceRoot, rootRel);
    if (!existsSync(books)) return [];
    return readdirSync(books, { withFileTypes: true })
      .filter((book) => book.isDirectory() && existsSync(join(books, book.name, 'checks')))
      .flatMap((book) =>
        readdirSync(join(books, book.name, 'checks'))
          .filter((file) => file.endsWith('.cel'))
          .map((file) => join(rootRel, book.name, 'checks', file)),
      );
  }).sort();
}

/** A rule that could not be evaluated over the facts, with why: a fact it reads is absent, or the rule is broken. */
export type CelUndecided = { readonly id: string; readonly reason: string };

/**
 * Every rule over `facts`: the findings of the rules decided, one per entry key a rule returns, and the rules not
 * decided. A rule that cannot be evaluated, or that returns anything but a list of entry keys, is not decided alone:
 * the other rules still run (decision 48 of the Versioning book).
 */
export function celEvaluation(
  rules: readonly CelRule[],
  facts: Facts,
): { readonly violations: readonly Violation[]; readonly undecided: readonly CelUndecided[] } {
  const violations: Violation[] = [];
  const undecided: CelUndecided[] = [];
  for (const rule of rules) {
    let items: readonly Finding[];
    try {
      items = evaluate(rule, facts);
    } catch (error) {
      undecided.push({ id: rule.id, reason: error instanceof Error ? error.message : String(error) });
      continue;
    }
    const tag: ViolationTag = (rule.tag ?? (/^NR-/.test(rule.id) ? rule.id : 'cel')) as ViolationTag;
    const subRule = SUB_RULE_ID.test(rule.id) ? (rule.id as SubRuleId) : undefined;
    violations.push(
      ...items.map(({ key, detail }) => ({
        rule: tag,
        ...(subRule === undefined ? {} : { subRule }),
        packageKey: key,
        message: `${rule.id}: ${rule.message}${detail === undefined ? '' : ` (${detail})`}`,
      })),
    );
  }
  return { violations, undecided };
}

/**
 * The findings of every rule over `facts`. Once every rule ran, a rule not decided throws: the check is not decided
 * (exit 2), never silently passed.
 */
export function celFindings(rules: readonly CelRule[], facts: Facts): readonly Violation[] {
  const { violations, undecided } = celEvaluation(rules, facts);
  if (undecided.length > 0) throw new Error(undecided.map((each) => each.reason).join('\n'));
  return violations;
}

type Finding = { readonly key: string; readonly detail?: string };

/**
 * `expr` with each line that holds only a `//` comment left empty: @bufbuild/cel fails to parse two such lines in a
 * row. The line count stays, so a parse error still names the line of the .cel file.
 */
function withoutCommentLines(expr: string): string {
  return expr
    .split('\n')
    .map((line) => (line.trimStart().startsWith('//') ? '' : line))
    .join('\n');
}

function evaluate(rule: CelRule, facts: Facts): readonly Finding[] {
  const result: unknown = run(withoutCommentLines(rule.expr), { self: toCel(facts) }, { funcs: strings });
  if (isCelError(result)) throw new Error(`${rule.id}: the CEL rule cannot be evaluated: ${result.message}`);
  if (typeof result === 'string' || result === null || typeof result !== 'object' || !(Symbol.iterator in result)) {
    throw new Error(`${rule.id}: the CEL rule returns ${String(result)}, not a list of entry keys`);
  }
  return [...(result as Iterable<unknown>)].map((item) => {
    if (typeof item === 'string') return { key: item };
    const pair =
      item !== null && typeof item === 'object' && Symbol.iterator in item ? [...(item as Iterable<unknown>)] : [];
    if (pair.length === 2 && typeof pair[0] === 'string' && typeof pair[1] === 'string') {
      return { key: pair[0], detail: pair[1] };
    }
    throw new Error(`${rule.id}: the CEL rule returns a list that holds something other than entry keys`);
  });
}

/** JSON as CEL's documented input: an object becomes a `Map`, the type CEL reads as a map. */
function toCel(value: unknown): CelInput {
  if (Array.isArray(value)) return value.map(toCel);
  if (value !== null && typeof value === 'object') {
    return new Map(Object.entries(value).map(([key, entry]) => [key, toCel(entry)]));
  }
  return value as CelInput;
}
