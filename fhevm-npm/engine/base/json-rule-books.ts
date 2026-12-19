/**
 * The rule books that `check --rule <ID> --json` covers for now: the one list. The pattern of their rule IDs, the
 * "stop" text and the `--json` help are all derived from it. A book moves onto `--json` by one line here.
 */
export const JSON_RULE_BOOKS = [
  { prefix: 'TOPO', name: 'topology' },
  { prefix: 'VEND', name: 'vendoring' },
  { prefix: 'VERS', name: 'versioning' },
  { prefix: 'DIST', name: 'distribution' },
  { prefix: 'PKGF', name: 'package.json fields' },
  { prefix: 'LOCK', name: 'lockfiles' },
  { prefix: 'GENE', name: 'generations' },
  { prefix: 'LIVE', name: 'live chains' },
  { prefix: 'DEPL', name: 'deployments' },
  { prefix: 'PAYL', name: 'payload contents' },
  { prefix: 'CONS', name: 'consumer tests' },
  { prefix: 'TOOL', name: 'tooling' },
  { prefix: 'DEPS', name: 'dependencies' },
  { prefix: 'PUBAPI', name: 'public API' },
  { prefix: 'DOCS', name: 'docs' },
] as const;

/** A rule ID of a covered book, such as TOPOR-01: its prefix, the rules letter R, a dash and two digits. Never a sub-rule ID. */
const JSON_RULE_ID = new RegExp(`^(${JSON_RULE_BOOKS.map((book) => book.prefix).join('|')})R-\\d{2}$`);

/** True for a rule ID of a book that `--json` covers, such as TOPOR-01. */
export function isJsonBookRuleId(id: string): boolean {
  return JSON_RULE_ID.test(id);
}

/** The covered books by name, as a sentence lists them: "topology, vendoring and lockfiles". */
export function jsonBooksPhrase(): string {
  return joinWithAnd(
    JSON_RULE_BOOKS.map((book) => book.name),
    'and',
  );
}

/** The first rule of each covered book, as examples: "TOPOR-01, VENDR-01 or LOCKR-01". */
export function jsonBooksExamples(): string {
  return joinWithAnd(
    JSON_RULE_BOOKS.map((book) => `${book.prefix}R-01`),
    'or',
  );
}

/** The items as a sentence lists them: "a", "a and b", "a, b and c"; with `or`, "a, b or c". */
export function joinWithAnd(items: readonly string[], word: 'and' | 'or'): string {
  if (items.length <= 1) return items.join('');

  return `${items.slice(0, -1).join(', ')} ${word} ${items.at(-1) ?? ''}`;
}
