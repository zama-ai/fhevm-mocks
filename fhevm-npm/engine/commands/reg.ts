import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { IssueSeverity, RegLookup } from '../base/reg.ts';
import {
  isEntryId,
  regHasBook,
  regHasKind,
  regKinds,
  regList,
  regLookup,
  regSections,
  regSubRules,
} from '../base/reg.ts';

/** The books and their kinds, in the repository that holds this tool (repo-local first, then vendored core). */
const RULES_ROOT: readonly string[] = [
  fileURLToPath(new URL('../../../rules', import.meta.url)),
  fileURLToPath(new URL('../../rules', import.meta.url)),
].filter((root) => existsSync(root));
const KINDS_ROOT = fileURLToPath(new URL('../../skills', import.meta.url));

/**
 * What `reg` is asked for: one entry or one section of it, printed or, with `exists`, answered by the exit
 * code alone; with `sections`, the section names of an entry; or with `list`, the IDs, of the book whose IDs
 * start with `head` when one is given.
 */
export type RegCommandInput =
  | {
      readonly mode: 'show' | 'exists';
      readonly id: string;
      readonly section?: string | undefined;
    }
  | {
      readonly mode: 'sections';
      readonly id: string;
    }
  | {
      readonly mode: 'kinds';
    }
  | {
      readonly mode: 'list';
      readonly head?: string | undefined;
      readonly kind?: string | undefined;
      readonly severity?: readonly IssueSeverity[] | undefined;
    };

/**
 * Prints one entry of the rule books, one section of it, its section names, the list of IDs, or the sub-rule
 * IDs of a rule, and returns the exit code: 0 when found, 1 when the ID or the section does not exist.
 * `exists` prints nothing. A list exits 0, even when empty, and 1 when its head names no book and no area. A book that cannot be read throws, and the CLI
 * exits 2.
 */
export function regCommand(input: RegCommandInput): number {
  if (input.mode === 'kinds') {
    const kinds = regKinds({ kindsRoot: KINDS_ROOT });
    if (kinds.length > 0) {
      console.log(kinds.map((k) => `${k.kind} (${k.letter})`).join('\n'));
    }
    return 0;
  }

  if (input.mode === 'list' && input.head !== undefined && isEntryId(input.head)) {
    return print(
      regSubRules({
        rulesRoot: RULES_ROOT,
        kindsRoot: KINDS_ROOT,
        id: input.head,
      }),
    );
  }

  if (input.mode === 'list') {
    const books = { rulesRoot: RULES_ROOT, kindsRoot: KINDS_ROOT };
    if (input.kind !== undefined && !regHasKind({ ...books, kind: input.kind })) {
      console.error(`🛑 no book has kind '${input.kind}'`);
      return 1;
    }
    if (input.head !== undefined && !regHasBook({ ...books, head: input.head, kind: input.kind })) {
      console.error(
        `🛑 no book holds IDs that start with '${input.head}-', and no area has the prefix '${input.head}'`,
      );
      return 1;
    }
    const ids = regList({ ...books, head: input.head, kind: input.kind, severity: input.severity });
    if (ids.length > 0) console.log(ids.join('\n'));
    return 0;
  }

  const result =
    input.mode === 'sections'
      ? regSections({
          rulesRoot: RULES_ROOT,
          kindsRoot: KINDS_ROOT,
          id: input.id,
        })
      : regLookup({
          rulesRoot: RULES_ROOT,
          kindsRoot: KINDS_ROOT,
          id: input.id,
          section: input.section,
        });

  if (input.mode === 'exists') return result.found ? 0 : 1;

  return print(result);
}

/**
 * Prints what was found, nothing for an empty text, or the reason on stderr, and returns the exit code.
 */
function print(result: RegLookup): number {
  if (!result.found) {
    console.error(`🛑 ${result.reason}.`);
    return 1;
  }

  if (result.text !== '') console.log(result.text);
  return 0;
}
