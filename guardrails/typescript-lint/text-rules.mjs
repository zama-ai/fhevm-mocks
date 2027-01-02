// Refuses some texts in the comments and the strings. The texts come from `settings.forbiddenText` of the ESLint
// configuration, each one with its own name: ESLint merges the settings of two blocks, and replaces the options of a rule.

/** A text between backticks, which an entry can allow: a value written on purpose, such as a path. */
const BACKTICK_SPAN = /`[^`\n]*`/g;

/** The header that a generator writes before any code, as the first comment of a file. Such a file is corrected at its source. */
const GENERATED_HEADER = /\bAUTO-GENERATED\b|\bDO NOT EDIT\b|@generated\b/;

/** An escape in the source of a string: `\\n`, `\\x2d`, `\\u{1F600}`. */
const ESCAPE = /\\(?:u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\s\S])/g;

const PLACES = ['comments', 'strings'];

/** An example as the rule reads it: a comment after its `//`, a string between its quotes. */
const AS_READ = { comments: (text) => ` ${text}`, strings: (text) => `'${text}'` };

const isText = (value) => typeof value === 'string' && value !== '';
const isTextList = (value) => Array.isArray(value) && value.length > 0 && value.every(isText);

/** The fields of an entry. All are mandatory, except those that say otherwise. */
const FIELDS = {
  /** The source of a regular expression. */
  pattern: { test: isText, form: 'the source of a regular expression' },
  in: {
    test: (value) => isTextList(value) && value.every((place) => PLACES.includes(place)),
    form: "a list of 'comments' and 'strings'",
  },
  /** What to write instead. `{{name}}` is the text that was found. */
  message: { test: isText, form: 'a text' },
  /** Examples. A pattern that is wrong refuses nothing, and nobody sees it: these make it fail. */
  refuses: { test: isTextList, form: 'a list of examples that the pattern refuses' },
  accepts: { test: isTextList, form: 'a list of examples that the pattern accepts' },
  ignoreCase: { test: (value) => typeof value === 'boolean', form: 'true or false', optional: true },
  /** A text that lies inside a match of one of these is allowed. */
  allow: { test: isTextList, form: 'a list of sources of regular expressions', optional: true },
  /** In a comment only: in a template string, backticks are the limits of the string. */
  allowInBackticks: { test: (value) => typeof value === 'boolean', form: 'true or false', optional: true },
  skipGeneratedFiles: { test: (value) => typeof value === 'boolean', form: 'true or false', optional: true },
};

/** The matches of an entry in a text, as `{ index, name }`. */
function find(entry, text, place) {
  const allowed = entry.allow.flatMap((pattern) =>
    [...text.matchAll(pattern)].map((match) => [match.index, match.index + match[0].length]),
  );
  // Blank the spans in place, so that every index still points at the same character.
  const searched =
    entry.allowInBackticks && place === 'comments'
      ? text.replace(BACKTICK_SPAN, (span) => ' '.repeat(span.length))
      : text;
  return [...searched.matchAll(entry.pattern)]
    .map((match) => ({ index: match.index, name: match[0] }))
    .filter(({ index, name }) => !allowed.some(([from, to]) => from <= index && index + name.length <= to));
}

function readEntry(key, given) {
  const stop = (message) => {
    throw new Error(`settings.forbiddenText.${key}: ${message}`);
  };
  if (typeof given !== 'object' || given === null) stop('write an object.');
  for (const field of Object.keys(given))
    if (!Object.hasOwn(FIELDS, field))
      stop(`unknown field '${field}'. The fields are: ${Object.keys(FIELDS).join(', ')}.`);
  for (const [field, { test, form, optional }] of Object.entries(FIELDS)) {
    if (given[field] === undefined && optional) continue;
    if (!test(given[field])) stop(`'${field}' must be ${form}.`);
  }

  const expression = (source) => {
    try {
      return new RegExp(source, given.ignoreCase ? 'gi' : 'g');
    } catch (error) {
      return stop(error.message);
    }
  };
  const entry = { ...given, pattern: expression(given.pattern), allow: (given.allow ?? []).map(expression) };
  for (const place of given.in) {
    for (const text of [...given.refuses, ...given.accepts])
      if (find(entry, AS_READ[place](text), place).some(({ name }) => name === ''))
        stop('the pattern matches an empty text.');
    for (const text of given.refuses)
      if (find(entry, AS_READ[place](text), place).length === 0)
        stop(`the pattern does not refuse its example, in ${place}: ${text}`);
    for (const text of given.accepts)
      if (find(entry, AS_READ[place](text), place).length > 0)
        stop(`the pattern refuses what it must accept, in ${place}: ${text}`);
  }
  return entry;
}

const readSettings = new WeakMap();

/** The entries of the configuration, checked once. */
function entriesOf(settings) {
  const given = settings.forbiddenText;
  if (typeof given !== 'object' || given === null || Object.keys(given).length === 0)
    throw new Error('The rule `forbidden-text` is on, and `settings.forbiddenText` gives no text: it refuses nothing.');
  if (!readSettings.has(given))
    readSettings.set(
      given,
      Object.entries(given).map(([key, entry]) => readEntry(key, entry)),
    );
  return readSettings.get(given);
}

/** @type {import('eslint').Rule.RuleModule} */
export const forbiddenText = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow the texts of `settings.forbiddenText` in comments and strings.' },
    schema: [],
    messages: { forbidden: '{{message}}' },
  },

  create(context) {
    const { sourceCode } = context;
    /** @type {any[]} ESLint gives each comment its range, which the type makes optional. */
    const comments = sourceCode.getAllComments();
    const isHashbang = ({ range }) => sourceCode.text.startsWith('#!', range[0]);
    const header = comments.find((comment) => !isHashbang(comment));
    const firstToken = sourceCode.ast.tokens[0];
    const isGenerated =
      header !== undefined &&
      (firstToken === undefined || header.range[0] < firstToken.range[0]) &&
      GENERATED_HEADER.test(header.value);
    const entries = entriesOf(context.settings).filter((entry) => !(isGenerated && entry.skipGeneratedFiles));

    const check = (place, start, text) => {
      for (const entry of entries) {
        if (!entry.in.includes(place)) continue;
        for (const { index, name } of find(entry, text, place))
          context.report({
            loc: {
              start: sourceCode.getLocFromIndex(start + index),
              end: sourceCode.getLocFromIndex(start + index + name.length),
            },
            messageId: 'forbidden',
            data: { message: entry.message.replaceAll('{{name}}', () => name) },
          });
      }
    };
    // The source text, quotes and escapes included, so that each index is a real position in the file.
    // An escape is blanked: in `'a\nTICKET-1'`, the `n` would hide the start of the word.
    const checkString = (node) =>
      check(
        'strings',
        node.range[0],
        sourceCode.text.slice(...node.range).replace(ESCAPE, (escape) => ' '.repeat(escape.length)),
      );

    return {
      Program() {
        // Without the delimiters: `//` and `/*` are both two characters long.
        for (const comment of comments) check('comments', comment.range[0] + 2, comment.value);
      },
      Literal(node) {
        if (typeof node.value === 'string') checkString(node);
      },
      TemplateElement: checkString,
    };
  },
};
