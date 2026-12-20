import type { Dirent } from 'node:fs';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

/** One or more `rules/` folders searched in order (repo-local first, then vendored core). */
export type RulesRoot = string | readonly string[];

function normalizeRulesRoots(rulesRoot: RulesRoot): readonly string[] {
  return typeof rulesRoot === 'string' ? [rulesRoot] : rulesRoot;
}

function displayBase(rulesRoot: RulesRoot): string {
  const first = normalizeRulesRoots(rulesRoot)[0];
  return first === undefined ? '.' : dirname(first);
}

/** Where the books and their kinds live, and what `reg` is asked for. */
export type RegLookupInput = {
  /** The `rules/` folder(s): each book is a folder whose README.md front matter names its kind and prefix. */
  readonly rulesRoot: RulesRoot;
  /** The folder of the `reg-<kind>/KIND.json` files, which give each kind its ID letter. */
  readonly kindsRoot: string;
  /** A rule, definition, issue or how-to ID, such as TOPOD-02. */
  readonly id: string;
  /** The heading of one `##` section, in any case, such as `definition`; absent for the whole entry. */
  readonly section?: string | undefined;
};

/** Valid issue severity grades, highest first (matching `reg-issues/KIND.json`). */
export const ISSUE_SEVERITIES = ['critical', 'high', 'medium', 'low'] as const;
export type IssueSeverity = (typeof ISSUE_SEVERITIES)[number];

/** Where the books and their kinds live, and which IDs `reg --list` keeps. */
export type RegListInput = {
  readonly rulesRoot: RulesRoot;
  readonly kindsRoot: string;
  /**
   * Keep only the IDs that start with `<head>-`, such as TOPOD; or, for the prefix of an area, such as TOPO,
   * the IDs of its definitions, its rules and its how-tos. Absent for every ID.
   */
  readonly head?: string | undefined;
  /** Keep only books of this kind, such as `issues`, `rules`, `definitions`, or `howtos`. Absent for every kind. */
  readonly kind?: string | undefined;
  /** Keep only entries whose front matter `severity` is one of these grades. Absent for every entry. */
  readonly severity?: readonly IssueSeverity[] | undefined;
};

/** The text that `reg` prints, or why it found nothing. */
export type RegLookup =
  | {
      readonly found: true;
      readonly text: string;
    }
  | {
      readonly found: false;
      readonly reason: string;
    };

/**
 * One book: the folder of its entries, the head every ID of the book starts with, as `TOPOD`, the prefix of its
 * area, as `TOPO`, and its kind, as `definitions`.
 */
type Book = {
  readonly entries: string;
  readonly head: string;
  readonly prefix: string;
  readonly kind: string;
  readonly excludeFromAreaList: boolean;
};

/** One discovered registry kind from `reg-<kind>/KIND.json`. */
export type RegKindInfo = {
  readonly kind: string;
  readonly letter: string;
  readonly excludeFromAreaList: boolean;
};

/**
 * Preferred display order when listing an area prefix (e.g. `TOPO`): definitions first, any additional
 * kinds (such as `facts`) next in alphabetical order, then rules, then how-tos. Kinds whose `KIND.json`
 * sets `"excludeFromAreaList": true` (such as `issues`) are omitted from bare area listings.
 */
function areaKindRank(kind: string): number {
  if (kind === 'definitions') return 0;
  if (kind === 'rules') return 2;
  if (kind === 'howtos') return 3;
  return 1;
}

const README = 'README.md';
const ENTRIES = 'entries';
const ID = /^([A-Z]+)-\d+[a-z]?$/;
/** The `fixes` list of a how-to's front matter, one `  - <sub-rule ID>` line each. */
const FIXES_FIELD = /^fixes:\n((?: {2}- .+\n?)+)/m;
/** A sub-rule ID: the rule ID, a dot, the number of the sub-rule in `## Rule`, as TOPOR-01.4. */
const SUB_RULE_ID = /^([A-Z]+-\d+[a-z]?)\.\d+$/;
/** The bold sub-rule ID that starts a sub-rule paragraph of `## Rule`, as `**TOPOR-01.4**`. */
const BOLD_SUB_RULE_ID = /^\*\*([A-Z]+-\d+[a-z]?\.\d+)\*\*/;
const FENCE = /^\s*(```|~~~)/;
const SECTION_HEADING = /^## +(.+?)\s*$/;
const TOP_HEADING = /^#{1,2} /;

/**
 * Finds the entry of an ID in the books under `rulesRoot`, and returns the entry, or one `##` section of it,
 * trimmed. A sub-rule ID, as TOPOR-01.4, returns its paragraph of `## Rule`, without its bold ID. Throws
 * when a book cannot be read: its README.md has a kind but no prefix, or the kind has no KIND.json with a
 * letter; and when a section is asked of a sub-rule ID.
 */
export function regLookup(input: RegLookupInput): RegLookup {
  const ruleId = SUB_RULE_ID.exec(input.id)?.[1];
  if (ruleId !== undefined) {
    if (input.section !== undefined) throw new Error(subRuleTakesNoSection(input.id));

    return subRuleLookup({
      ...input,
      ruleId,
    });
  }

  const entry = readEntry(input);
  if (!entry.found || input.section === undefined) return entry;

  const section = sectionText({
    text: entry.text,
    name: input.section,
  });
  if (section === undefined) return notFound(`${input.id} has no '## ${input.section}' section`);

  return found(section);
}

/**
 * The `##` section names of the entry of an ID, in lower case, one per line, as `--section` takes them.
 * Throws as regLookup does.
 */
export function regSections(input: RegLookupInput): RegLookup {
  if (SUB_RULE_ID.test(input.id)) throw new Error(subRuleTakesNoSection(input.id));

  const entry = readEntry(input);
  if (!entry.found) return entry;

  return found(sectionNames(entry.text).join('\n'));
}

function subRuleTakesNoSection(id: string): string {
  return `${id} is a sub-rule: --section and --sections take the ID of its rule.`;
}

type SubRuleLookupInput = RegLookupInput & {
  /** The ID of the rule that holds the sub-rule, as TOPOR-01 for TOPOR-01.4. */
  readonly ruleId: string;
};

/**
 * The paragraph of `## Rule` that starts with the bold sub-rule ID, as `**TOPOR-01.4**`, without that ID, or why
 * there is none.
 */
function subRuleLookup(input: SubRuleLookupInput): RegLookup {
  const entry = readEntry({
    ...input,
    id: input.ruleId,
  });
  if (!entry.found) return entry;

  const paragraph = ruleParagraphs(entry.text).find((block: string) => block.startsWith(`**${input.id}**`));
  if (paragraph === undefined) return notFound(`${input.ruleId} has no sub-rule ${input.id} in its '## Rule'`);

  return found(paragraph.slice(`**${input.id}**`.length).trim());
}

/**
 * The sub-rule IDs of a rule, one per line in their order in `## Rule`: each paragraph that starts with
 * `**<rule ID>.<n>**`. Empty when the rule has none; not found when the rule does not exist. Throws as
 * regLookup does.
 */
export function regSubRules(input: RegLookupInput): RegLookup {
  const entry = readEntry(input);
  if (!entry.found) return entry;

  const ids = ruleParagraphs(entry.text).flatMap((block: string) => {
    const id = BOLD_SUB_RULE_ID.exec(block)?.[1];
    return id !== undefined && SUB_RULE_ID.exec(id)?.[1] === input.id ? [id] : [];
  });

  return found(ids.join('\n'));
}

/**
 * True for a rule, definition or issue ID, as TOPOR-01; false for a sub-rule ID or a book head.
 */
export function isEntryId(value: string): boolean {
  return ID.test(value);
}

/**
 * The paragraphs of the `## Rule` section of an entry, split at blank lines; none when it has no such section.
 */
function ruleParagraphs(entryText: string): string[] {
  const rule = sectionText({
    text: entryText,
    name: 'rule',
  });
  return rule === undefined ? [] : rule.split(/\n\s*\n/);
}

/**
 * The whole entry of an ID, trimmed, or why no entry holds it.
 */
function readEntry(input: RegLookupInput): RegLookup {
  const head = ID.exec(input.id)?.[1];
  if (head === undefined) return notFound(`'${input.id}' is not an ID, such as TOPOD-02 or NR-55`);

  const book = loadBooks(input).find((candidate: Book) => candidate.head === head);
  if (book === undefined) return notFound(`no book holds IDs that start with '${head}-'`);

  const path = join(book.entries, `${input.id}.md`);
  if (!existsSync(path)) {
    const shown = relative(displayBase(input.rulesRoot), book.entries).split(sep).join('/');
    return notFound(`${input.id} has no entry in ${shown}`);
  }

  return found(readFileSync(path, 'utf8').trim());
}

/**
 * Every ID of every book under `rulesRoot`, or of the book whose IDs start with `head`: the names of the
 * entry files that have the ID form of their book. Book by book, and in number order within a book.
 */
export function regList(input: RegListInput): string[] {
  const severities = input.severity === undefined ? undefined : new Set<string>(input.severity);
  return selectBooks(input).flatMap((book: Book) => {
    const ids = bookIds(book);
    if (severities === undefined) return ids;
    return ids.filter((id: string) => {
      const value = frontMatter(readFileSync(join(book.entries, `${id}.md`), 'utf8')).get('severity');
      return value !== undefined && severities.has(value);
    });
  });
}

/** True when `head` names a book, as TOPOD, or an area prefix with definitions, rules or how-tos, as TOPO. */
export function regHasBook(input: RegListInput & { readonly head: string }): boolean {
  return selectBooks(input).length > 0;
}

/** True when at least one book under `rulesRoot` has the given `kind`, such as `issues` or `rules`. */
export function regHasKind(input: RegListInput & { readonly kind: string }): boolean {
  return loadBooks(input).some((book: Book) => book.kind === input.kind);
}

/** Every registry kind discovered from `reg-<kind>/KIND.json` under `kindsRoot`, sorted by kind name. */
export function regKinds(input: { readonly kindsRoot: string }): readonly RegKindInfo[] {
  if (!existsSync(input.kindsRoot)) return [];
  const kinds: RegKindInfo[] = [];
  for (const entry of readdirSync(input.kindsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('reg-')) continue;
    const kind = entry.name.slice('reg-'.length);
    const kindFile = join(input.kindsRoot, entry.name, 'KIND.json');
    if (!existsSync(kindFile)) continue;
    const info = readKindInfo({ kindsRoot: input.kindsRoot, kind });
    kinds.push(info);
  }
  return kinds.sort((a, b) => a.kind.localeCompare(b.kind));
}

function selectBooks(input: RegListInput): Book[] {
  const all = loadBooks(input);
  const books = input.kind === undefined ? all : all.filter((book: Book) => book.kind === input.kind);
  const head = input.head;
  if (head === undefined) return books;

  const exact = books.filter((book: Book) => book.head === head);
  if (exact.length > 0) return exact;

  if (input.kind !== undefined) {
    return books.filter((book: Book) => head !== '' && book.prefix === head);
  }

  return books
    .filter((book: Book) => head !== '' && book.prefix === head && !book.excludeFromAreaList)
    .sort((a: Book, b: Book) => areaKindRank(a.kind) - areaKindRank(b.kind) || a.kind.localeCompare(b.kind));
}

/** The IDs of one book, in number order: TOPOR-02 before TOPOR-10. */
function bookIds(book: Book): string[] {
  if (!existsSync(book.entries)) return [];

  return readdirSync(book.entries)
    .filter((name: string) => name.endsWith('.md'))
    .map((name: string) => name.slice(0, -'.md'.length))
    .filter((id: string) => ID.exec(id)?.[1] === book.head)
    .sort((a: string, b: string) =>
      a.localeCompare(b, 'en', {
        numeric: true,
      }),
    );
}

/**
 * The how-tos that may fix each sub-rule, as alternatives: each live how-to, of every book of kind howtos, under each
 * sub-rule ID that its `fixes` list names, in number order. A RETIRED how-to fixes nothing. A sub-rule that no how-to
 * lists has no key. `check-howto-fixes` proves each listed ID is a sub-rule of a live rule.
 */
export function regFixingHowtos(input: Omit<RegListInput, 'head'>): ReadonlyMap<string, readonly string[]> {
  const fixing = new Map<string, string[]>();

  for (const book of loadBooks(input).filter((candidate: Book) => candidate.kind === 'howtos')) {
    for (const id of bookIds(book)) {
      const text = readFileSync(join(book.entries, `${id}.md`), 'utf8');
      if (frontMatter(text).get('tag') === 'RETIRED') continue;

      const front = text.split('\n---')[0] ?? '';
      for (const line of FIXES_FIELD.exec(front)?.[1]?.match(/(?<=^ {2}- ).+$/gm) ?? []) {
        const subRule = line.trim();
        fixing.set(subRule, [...(fixing.get(subRule) ?? []), id]);
      }
    }
  }

  return fixing;
}

/** A prompt that judges a sub-rule no script decides: `rules/<book>/checks/<sub-rule ID>.prompt.md`. */
export type RegPrompt = {
  readonly subRule: string;
  /** The file, relative to the folder that holds `rules/`, such as `rules/lockfiles/checks/LOCKR-01.3.prompt.md`. */
  readonly file: string;
  /** From the file's front matter: true to give the prompt to a fresh subagent, false to run it yourself. */
  readonly freshSubagent: boolean;
};

/**
 * The prompts of a rule's sub-rules, in sub-rule order: each `<rule ID>.<n>.prompt.md` in the `checks` folder of a
 * book under `rulesRoot`, beside the `.cel` files. Throws on a prompt whose front matter has no `freshSubagent` of
 * `true` or `false`, or no text after it.
 */
export function regPrompts(input: { readonly rulesRoot: RulesRoot; readonly ruleId: string }): RegPrompt[] {
  if (!/^[A-Z]*R-\d+[a-z]?$/.test(input.ruleId)) throw new Error(`'${input.ruleId}' is not a rule ID`);
  const name = new RegExp(`^(${input.ruleId}\\.\\d+)\\.prompt\\.md$`);
  const prompts: RegPrompt[] = [];
  const base = displayBase(input.rulesRoot);

  for (const root of normalizeRulesRoots(input.rulesRoot)) {
    for (const book of subfolders(root)) {
      const checks = join(book, 'checks');
      if (!existsSync(checks)) continue;

      for (const file of readdirSync(checks)) {
        const subRule = name.exec(file)?.[1];
        if (subRule === undefined) continue;

        const path = join(checks, file);
        const text = readFileSync(path, 'utf8');
        const shown = relative(base, path).split(sep).join('/');
        const fresh = frontMatter(text).get('freshSubagent');
        if (fresh !== 'true' && fresh !== 'false') throw new Error(`${shown} has no freshSubagent: true or false`);
        if (text.split('\n---').slice(1).join('\n---').trim() === '') throw new Error(`${shown} holds no prompt`);

        prompts.push({ subRule, file: shown, freshSubagent: fresh === 'true' });
      }
    }
  }

  return prompts.sort((a: RegPrompt, b: RegPrompt) => a.subRule.localeCompare(b.subRule, 'en', { numeric: true }));
}

function found(text: string): RegLookup {
  return {
    found: true,
    text,
  };
}

function notFound(reason: string): RegLookup {
  return {
    found: false,
    reason,
  };
}

////////////////////////////////////////////////////////////////////////////////
// Books
////////////////////////////////////////////////////////////////////////////////

/**
 * Every book under `rulesRoot`: a README.md one or two folders down whose front matter has a `kind`. A
 * README.md without a kind, such as the one that lists the books, is not a book.
 */
function loadBooks(input: RegListInput): Book[] {
  const books: Book[] = [];

  for (const root of normalizeRulesRoots(input.rulesRoot)) {
    for (const folder of bookFolderCandidates(root)) {
      const readme = join(folder, README);
      if (!existsSync(readme)) continue;

      const front = frontMatter(readFileSync(readme, 'utf8'));
      const kind = front.get('kind');
      if (kind === undefined) continue;

      const prefix = front.get('prefix');
      if (prefix === undefined) throw new Error(`${readme} names the kind '${kind}' but no prefix.`);

      const kindInfo = readKindInfo({
        kindsRoot: input.kindsRoot,
        kind,
      });
      books.push({
        entries: join(folder, ENTRIES),
        prefix,
        kind,
        head: `${prefix}${kindInfo.letter}`,
        excludeFromAreaList: kindInfo.excludeFromAreaList,
      });
    }
  }

  return books;
}

/** The folders one and two levels below `rulesRoot`, such as `__issues__` and `topology/definitions`. */
function bookFolderCandidates(rulesRoot: string): string[] {
  const children = subfolders(rulesRoot);
  return [...children, ...children.flatMap((child: string) => subfolders(child))];
}

function subfolders(folder: string): string[] {
  return readdirSync(folder, {
    withFileTypes: true,
  })
    .filter((entry: Dirent) => entry.isDirectory())
    .map((entry: Dirent) => join(folder, entry.name));
}

type KindLetterInput = {
  readonly kindsRoot: string;
  readonly kind: string;
};

/**
 * The ID letter and area-list flag of a kind, from `reg-<kind>/KIND.json`: the one file the registry scripts read it from too.
 */
function readKindInfo(input: KindLetterInput): RegKindInfo {
  const path = join(input.kindsRoot, `reg-${input.kind}`, 'KIND.json');
  if (!existsSync(path)) throw new Error(`The kind '${input.kind}' has no ${path}.`);

  const parsed = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  const letter: unknown = parsed.letter;
  if (typeof letter !== 'string' || !/^[A-Z]$/.test(letter)) throw new Error(`${path} has no one-letter "letter".`);

  return {
    kind: input.kind,
    letter,
    excludeFromAreaList: parsed.excludeFromAreaList === true,
  };
}

/**
 * The `key: value` lines at the top level of a front matter, values unquoted. Nested lines, such as the
 * groups of a README.md, are skipped.
 */
function frontMatter(text: string): Map<string, string> {
  const values = new Map<string, string>();
  const lines = text.split('\n');
  if (lines[0] !== '---') return values;

  for (const line of lines.slice(1)) {
    if (line === '---') break;

    const match = /^([a-z][A-Za-z-]*):\s*(.*)$/.exec(line);
    if (match?.[1] === undefined || match[2] === undefined) continue;

    values.set(match[1], unquote(match[2].trim()));
  }

  return values;
}

function unquote(value: string): string {
  return /^(['"]).*\1$/.test(value) ? value.slice(1, -1) : value;
}

////////////////////////////////////////////////////////////////////////////////
// Sections
////////////////////////////////////////////////////////////////////////////////

type SectionTextInput = {
  readonly text: string;
  readonly name: string;
};

/**
 * The lines under the `## <name>` heading, compared in any case, up to the next `#` or `##` heading outside
 * a code block, trimmed; undefined when no such heading exists.
 */
function sectionText(input: SectionTextInput): string | undefined {
  const wanted = input.name.trim().toLowerCase();
  const body: string[] = [];
  let inside = false;
  let inFence = false;

  for (const line of input.text.split('\n')) {
    const heading = inFence ? undefined : SECTION_HEADING.exec(line)?.[1];

    if (inside && !inFence && TOP_HEADING.test(line)) break;
    if (FENCE.test(line)) inFence = !inFence;

    if (inside) {
      body.push(line);
      continue;
    }

    if (heading?.toLowerCase() === wanted) inside = true;
  }

  return inside ? body.join('\n').trim() : undefined;
}

/**
 * The names of the `##` headings outside a code block, in lower case, in their order.
 */
function sectionNames(text: string): string[] {
  const names: string[] = [];
  let inFence = false;

  for (const line of text.split('\n')) {
    if (FENCE.test(line)) {
      inFence = !inFence;
      continue;
    }

    const heading = inFence ? undefined : SECTION_HEADING.exec(line)?.[1];
    if (heading !== undefined) names.push(heading.toLowerCase());
  }

  return names;
}
