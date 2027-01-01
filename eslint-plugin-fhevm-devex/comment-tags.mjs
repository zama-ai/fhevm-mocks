// The tags that agents write in comments. ESLint reads them as plain text, so a wrong one would be lost in silence.

const KINDS = ['design', 'generate', 'lint', 'check', 'test'];

/** Text between backticks only talks about a tag. */
const BACKTICK_SPAN = /`[^`\n]*`/g;

/** A line that a tool reads, or a separator: it gives no reason to the reader. */
const NOT_A_SENTENCE = /^\s*(?:@|\/|eslint-|prettier-ignore|forge-lint|solhint-)/;

/**
 * The comments as groups of lines, each with its text and its place. Line comments that follow each other form one
 * group, as a reader sees them. A comment after code stands alone.
 */
function commentGroups(sourceCode) {
  const groups = [];
  let previous;
  for (const comment of sourceCode.getAllComments()) {
    // A hashbang: no reader and no tag.
    if (comment.type === 'Shebang') continue;
    const first = comment.loc.start.line;
    const isAlone = sourceCode.lines[first - 1].slice(0, comment.loc.start.column).trim() === '';
    const lines = comment.value.split(/\r?\n/).map((value, index) => {
      // The star that opens a line of a block comment is not text.
      const star = comment.type === 'Block' ? (/^\s*\*+(?!\/)/.exec(value)?.[0].length ?? 0) : 0;
      const text = (' '.repeat(star) + value.slice(star)).replace(BACKTICK_SPAN, (span) => ' '.repeat(span.length));
      return { text, line: first + index, column: index === 0 ? comment.loc.start.column + 2 : 0 };
    });

    const continues = comment.type === 'Line' && isAlone && previous?.canContinue && previous.last === first - 1;
    if (continues) groups.at(-1).push(...lines);
    else groups.push(lines);
    previous = { canContinue: comment.type === 'Line' && isAlone, last: first };
  }
  return groups;
}

const locOf = ({ line, column }, index, length) => ({
  start: { line, column: column + index },
  end: { line, column: column + index + length },
});

/** `@until-tool <kind>: <what the tool must catch>`, on its own line, after the sentence that gives the reason. */
export const validUntilTool = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      form: `Write \`@until-tool <kind>: <what the tool must catch>\`. The kind is one of: ${KINDS.join(', ')}.`,
      kind: `'{{kind}}' is not a kind of tool. The kind is one of: ${KINDS.join(', ')}.`,
      ownLine:
        'Write `@until-tool` at the start of its own comment line. Elsewhere, the list of waiting tools misses it.',
      sentence:
        'Write the reason above `@until-tool`: what must stay true, and what breaks. Until the tool exists, the ' +
        'comment is the only protection.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      Program() {
        for (const group of commentGroups(sourceCode)) {
          for (const [position, line] of group.entries()) {
            for (const match of line.text.matchAll(/@until-tool(?![\w-])/g)) {
              const report = (messageId, data) =>
                context.report({ loc: locOf(line, match.index, match[0].length), messageId, data });

              if (line.text.slice(0, match.index).trim() !== '') {
                report('ownLine');
                continue;
              }
              const kind = /^ +([\w-]+): +\S/.exec(line.text.slice(match.index + match[0].length))?.[1];
              // In the source, because a text in backticks is blank here.
              const source = sourceCode.lines[line.line - 1].slice(line.column + match.index + match[0].length);
              const written = kind ?? /^ +([\w-]+): +\S/.exec(source.replace(/\*\/\s*$/, ''))?.[1];
              if (written === undefined) report('form');
              else if (!KINDS.includes(written)) report('kind', { kind: written });

              const hasSentence = group
                .slice(0, position)
                .some(({ text }) => /\p{L}{2}/u.test(text) && !NOT_A_SENTENCE.test(text));
              if (!hasSentence) report('sentence');
            }
          }
        }
      },
    };
  },
};

/** Each tag, with the number of wrong letters that still looks like it: one for a short name, near `@node`. */
const TAGS = [
  { tag: '@until-tool', typos: 2 },
  { tag: '@see-code', typos: 1 },
  { tag: '@no-code', typos: 1 },
];
const lettersOf = (name) => name.toLowerCase().replace(/[^a-z]/g, '');

/** The number of letters to add, remove or replace to go from `a` to `b`. */
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1)
      next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

/** A tag that is misspelled, or that nothing reads yet, looks like a protection and gives none. */
export const unknownCommentTag = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      misspelled: "'{{name}}' is not a tag. Write '{{tag}}'.",
      notYet: "No script reads '{{name}}' today, so it protects nothing. Remove it, and give the full reason in words.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      Program() {
        for (const line of commentGroups(sourceCode).flat()) {
          // No documentation tag starts with `@until`, and the name alone is a tag that lost its `@`.
          const match = /^(\s*)(@[A-Za-z][\w-]*|until-tool(?![\w-]))/.exec(line.text);
          if (match === null) continue;
          const [, indent, name] = match;
          if (name === '@until-tool') continue;

          const report = (messageId, data) =>
            context.report({ loc: locOf(line, indent.length, name.length), messageId, data });
          if (TAGS.some(({ tag }) => tag === name)) {
            report('notYet', { name });
            continue;
          }
          const letters = lettersOf(name);
          const meant = letters.startsWith('until')
            ? TAGS[0]
            : TAGS.find(({ tag, typos }) => distance(letters, lettersOf(tag)) <= typos);
          if (meant !== undefined) report('misspelled', { name, tag: meant.tag });
        }
      },
    };
  },
};
