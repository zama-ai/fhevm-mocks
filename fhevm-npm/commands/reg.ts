import { fileURLToPath } from 'node:url';
import { regList, regLookup, regSections } from '../base/reg.ts';

/** The books and their kinds, in the repository that holds this tool, as enforced-rules.ts reads them. */
const RULES_ROOT = fileURLToPath(new URL('../../rules', import.meta.url));
const KINDS_ROOT = fileURLToPath(new URL('../../.claude/skills', import.meta.url));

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
      readonly mode: 'list';
      readonly head?: string | undefined;
    };

/**
 * Prints one entry of the rule books, one section of it, its section names, or the list of IDs, and returns the exit code: 0
 * when found, 1 when the ID or the section does not exist. `exists` prints nothing. A list exits 0, even
 * when empty. A book that cannot be read throws, and the CLI exits 2.
 */
export function regCommand(input: RegCommandInput): number {
  if (input.mode === 'list') {
    const ids = regList({
      rulesRoot: RULES_ROOT,
      kindsRoot: KINDS_ROOT,
      head: input.head,
    });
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

  if (!result.found) {
    console.error(`🛑 ${result.reason}.`);
    return 1;
  }

  console.log(result.text);
  return 0;
}
