// The tags that agents write in comments. ESLint reads them as plain text, so a wrong one would be lost in silence.
//
// Their names come from `settings.commentTags` of the ESLint configuration, which each language can change.

import { resolveTarget } from './code-targets.mjs';
import { kindOf } from './files.mjs';

export const DEFAULT_TAGS = {
  /** Links a comment to the code that proves it. */
  codeLink: '@see-code',
  /** Says that no code can prove the comment, and why. */
  noCode: '@no-code',
  /** Marks a comment that a tool must replace. */
  untilTool: '@until-tool',
};

export const isTagName = (name) => /^@(?:custom:)?[A-Za-z][\w-]*$/.test(name);

/** The names of the tags, by role. */
export function tagsOf({ settings }) {
  const given = settings.commentTags ?? {};
  for (const role of Object.keys(given))
    if (!(role in DEFAULT_TAGS))
      throw new Error(
        `settings.commentTags: unknown role '${role}'. The roles are: ${Object.keys(DEFAULT_TAGS).join(', ')}.`,
      );
  const tags = { ...DEFAULT_TAGS, ...given };
  const names = Object.values(tags);
  const wrong = names.find((name) => !isTagName(name));
  if (wrong !== undefined) throw new Error(`settings.commentTags: '${wrong}' is not a tag, such as '@see-code'.`);
  if (new Set(names).size < names.length) throw new Error('settings.commentTags: two roles have the same name.');
  return tags;
}

/** Each place where the text has this tag, and no longer word. */
const placesOf = (text, tag) => text.matchAll(new RegExp(`${tag}(?![\\w-])`, 'g'));

export const KINDS = ['design', 'generate', 'lint', 'check', 'test'];

/** Text between backticks only talks about a tag. */
const BACKTICK_SPAN = /`[^`\n]*`/g;

/** A line that a tool reads, or a separator: it gives no reason to the reader. */
const NOT_A_SENTENCE = /^\s*(?:@|\/|eslint-|prettier-ignore|forge-lint|solhint-)/;

/**
 * The comments as groups of lines, each with its text and its place. Line comments that follow each other form one
 * group, as a reader sees them. A comment after code stands alone.
 */
export function commentGroups(sourceCode) {
  const groups = [];
  let previous;
  for (const comment of sourceCode.getAllComments()) {
    // A hashbang: no reader and no tag.
    if (comment.type === 'Shebang') continue;
    const first = comment.loc.start.line;
    const isAlone = sourceCode.lines[first - 1].slice(0, comment.loc.start.column).trim() === '';
    const isDoc = /^\/(?:\*\*|\/\/)/.test(sourceCode.text.slice(...comment.range));
    const lines = comment.value.split(/\r?\n/).map((value, index) => {
      // The star that opens a line of a block comment is not text.
      const star = comment.type === 'Block' ? (/^\s*\*+(?!\/)/.exec(value)?.[0].length ?? 0) : 0;
      const text = (' '.repeat(star) + value.slice(star)).replace(BACKTICK_SPAN, (span) => ' '.repeat(span.length));
      return {
        text,
        line: first + index,
        column: index === 0 ? comment.loc.start.column + (comment.markerLength ?? 2) : 0,
        isDoc,
      };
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

/** Whether a line above this one, in the same group, gives a reason in words. */
const hasSentence = (group, position) =>
  group.slice(0, position).some(({ text }) => /\p{L}{2}/u.test(text) && !NOT_A_SENTENCE.test(text));

/** What follows a tag, as the source writes it: a text in backticks is blank in the groups. */
const afterTag = (sourceCode, line, match) =>
  sourceCode.lines[line.line - 1].slice(line.column + match.index + match[0].length).replace(/\*\/\s*$/, '');

/** The marker that starts a line, as `{ kind, tool }`: both are undefined when its form is wrong. */
export function readUntilTool(sourceCode, line, tag) {
  const [match] = placesOf(line.text, tag);
  if (match === undefined || line.text.slice(0, match.index).trim() !== '') return undefined;
  const [, kind, tool] = /^ +([\w-]+): +(\S.*?)\s*$/.exec(afterTag(sourceCode, line, match)) ?? [];
  return { kind, tool };
}

/** `@until-tool <kind>: <what the tool must catch>`, on its own line, after the sentence that gives the reason. */
export const validUntilTool = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      form: `Write \`{{tag}} <kind>: <what the tool must catch>\`. The kind is one of: ${KINDS.join(', ')}.`,
      kind: `'{{kind}}' is not a kind of tool. The kind is one of: ${KINDS.join(', ')}.`,
      ownLine:
        'Write `{{tag}}` at the start of its own comment line. Elsewhere, the list of waiting tools misses it. To only ' +
        'mention it, write it between backticks.',
      solidityDoc: 'Write `{{tag}}` in a `//` comment: in NatSpec, solc refuses a tag that it does not know.',
      sentence:
        'Write the reason above `{{tag}}`: what must stay true, and what breaks. Until the tool exists, the ' +
        'comment is the only protection.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    const { untilTool: tag } = tagsOf(context);
    return {
      Program() {
        for (const group of commentGroups(sourceCode)) {
          for (const [position, line] of group.entries()) {
            for (const match of placesOf(line.text, tag)) {
              const report = (messageId, data) =>
                context.report({
                  loc: locOf(line, match.index, match[0].length),
                  messageId,
                  data: { tag, ...data },
                });

              if (line.text.slice(0, match.index).trim() !== '') {
                report('ownLine');
                continue;
              }
              const kind = readUntilTool(sourceCode, line, tag)?.kind;
              if (kind === undefined) report('form');
              else if (!KINDS.includes(kind)) report('kind', { kind });
              if (line.isDoc && kindOf(context.filename) === 'solidity' && !tag.startsWith('@custom:'))
                report('solidityDoc');
              if (!hasSentence(group, position)) report('sentence');
            }
          }
        }
      },
    };
  },
};

const LINK = /^ +(\S+?)#("[^"]+"|[^\s"]+)(?: +([0-9a-f]{8}))?\s*$/;

/**
 * `@see-code <file>#<name> <fingerprint>`: the code that proves a comment, and what it was when somebody last checked
 * that it does. `@no-code <reason>`: no code can prove it.
 *
 * It fixes nothing by itself: a new fingerprint says that somebody evaluated the comment again.
 */
export const validCodeLink = {
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: {
          /** The folder that the paths start from. */
          root: { type: 'string' },
          /** The version of solc that reads the Solidity targets. */
          solc: { type: 'string' },
          /** Short names in the paths, such as one for the folder of the current version. */
          pathAliases: { type: 'object', additionalProperties: { type: 'string' } },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      form: 'Write `{{tag}} <file>#<name> <fingerprint>`. For a test, the name is its title in double quotes.',
      noCodeForm:
        'Write `{{tag}} decision` when the reason is a choice, or `{{tag}} outside` when it is in a service whose ' +
        'code cannot be read here.',
      ownLine: 'Write `{{tag}}` at the start of its own comment line. To only mention it, write it between backticks.',
      doc: 'Write `{{tag}}` in a plain comment. The users of this code read its documentation, and cannot open the link.',
      sentence: 'Write the reason above `{{tag}}`, in full: a reader who is busy does not open the link.',
      notFromRoot: "'{{path}}' must start from the root of the repository, without `./` or `..`.",
      noFile: "'{{path}}' does not exist. Find where its code went, then check that the comment is still true.",
      noReader: "No name can be found in '{{path}}': this kind of file is not read. Link to other code.",
      unreadable: "'{{path}}' cannot be read: {{reason}}",
      noName:
        "'{{path}}' has no '{{name}}'.{{hint}} If it moved or changed its name, check that the comment is still true.",
      ambiguous: "'{{name}}' names several places in '{{path}}': {{names}}. Link to one of them, or to what holds it.",
      linkedPackage:
        "'{{name}}' is a link to a folder, such as a package of this repository: its version stays the same when its " +
        'code changes. Link to its file from the root, with a fingerprint.',
      notInstalled: "The dependency '{{name}}' is not installed.",
      version:
        "'{{name}}' is now at {{installed}}, and the comment was checked with {{version}}. Check that it is still " +
        'true, then write the new version.',
      noFingerprint:
        'Check that `{{name}}` proves the comment, then write its fingerprint at the end of the link: {{fingerprint}}',
      changed:
        '`{{name}}` changed since somebody checked this comment. Read both again. If the comment is still true, write ' +
        'the new fingerprint, {{fingerprint}}. If it is not, first correct the comment, and the code that it protects.',
      dependencyFingerprint: 'Remove the fingerprint: the version of a dependency already says that it did not change.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    const { codeLink, noCode } = tagsOf(context);
    const { root = context.cwd, solc = '', pathAliases = {} } = context.options[0] ?? {};

    const checkLink = (text, report) => {
      const [, path, name, fingerprint] = LINK.exec(text) ?? [];
      if (path === undefined) return report('form');
      const target = resolveTarget({ path, name, from: context.filename, root, solc, pathAliases });
      if (target.problem !== undefined) return report(target.problem, target.data);
      if (target.fingerprint === undefined) return fingerprint && report('dependencyFingerprint');
      if (fingerprint === undefined) return report('noFingerprint', { name, fingerprint: target.fingerprint });
      if (fingerprint !== target.fingerprint) return report('changed', { name, fingerprint: target.fingerprint });
      return undefined;
    };
    const checkNoCode = (text, report) => /^ +(?:decision|outside)\s*$/.test(text) || report('noCodeForm');

    return {
      Program() {
        for (const group of commentGroups(sourceCode)) {
          for (const [position, line] of group.entries()) {
            for (const [tag, check] of [
              [codeLink, checkLink],
              [noCode, checkNoCode],
            ]) {
              for (const match of placesOf(line.text, tag)) {
                const report = (messageId, data) =>
                  context.report({
                    loc: locOf(line, match.index, match[0].length),
                    messageId,
                    data: { tag, ...data },
                  });

                if (line.text.slice(0, match.index).trim() !== '') {
                  report('ownLine');
                  continue;
                }
                if (line.isDoc) report('doc');
                if (!hasSentence(group, position)) report('sentence');
                check(afterTag(sourceCode, line, match), report);
              }
            }
          }
        }
      },
    };
  },
};

const lettersOf = (name) => name.toLowerCase().replace(/[^a-z]/g, '');

/** The number of wrong letters that still looks like a tag: one for a short name, near `@node`. */
const typosOf = (tag) => (lettersOf(tag).length > 8 ? 2 : 1);

/** The number of letters to add, remove or replace to go from `a` to `b`. */
function distance(a, b) {
  /** @type {any[]} Each index below is inside the row. */
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    /** @type {any[]} */
    const next = [i];
    for (let j = 1; j <= b.length; j += 1)
      next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

/** What follows each tag when it is ours. */
const OUR_FORM = {
  codeLink: /^ +\S+\.?\S*#\S/,
  noCode: /^ +(?:decision|outside)\s*$/,
  untilTool: new RegExp(`^ +(?:${KINDS.join('|')}): `),
};

/** A link with its fingerprint, whatever the name of its tag: no other tool writes this. */
const ANY_LINK = /^ +\S+#(?:"[^"]+"|[^\s"]+) +[0-9a-f]{8}\s*$/;

/** A tag that is misspelled, or that has another name here, looks like a protection and gives none. */
export const unknownCommentTag = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      misspelled: "'{{name}}' is not a tag. Write '{{tag}}'.",
      renamed: "Write '{{tag}}' here, not '{{name}}', so nothing checks this line.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    const tags = Object.values(tagsOf(context));
    // A name such as `until-tool` is not a word, so alone at the start of a line it is a tag that lost its `@`.
    const bare = tags.filter((tag) => tag.includes('-')).map((tag) => tag.slice(1));
    return {
      Program() {
        for (const line of commentGroups(sourceCode).flat()) {
          const match = /^(\s*)(@(?:custom:)?[A-Za-z][\w-]*|[A-Za-z][\w:-]*)/.exec(line.text);
          if (match === null) continue;
          const [, indent = '', name = ''] = match;
          if (tags.includes(name) || (!name.startsWith('@') && !bare.includes(name))) continue;
          const rest = line.text.slice(match[0].length);
          // "No-code" is also a word.
          if (`@${name}` === tagsOf(context).noCode && !OUR_FORM.noCode.test(rest)) continue;

          const role = Object.keys(DEFAULT_TAGS).find((key) => DEFAULT_TAGS[key] === name);
          if (role !== undefined) {
            // Another tool can own this name, which is a good reason to rename ours: only our form is a mistake.
            if (OUR_FORM[role]?.test(rest))
              context.report({
                loc: locOf(line, indent.length, name.length),
                messageId: 'renamed',
                data: { name, tag: tagsOf(context)[role] },
              });
            continue;
          }

          const letters = lettersOf(name);
          const meant =
            // No documentation tag starts with `@until`.
            tags.find((tag) => tag.startsWith('@until') && letters.startsWith('until')) ??
            tags.find((tag) => distance(letters, lettersOf(tag)) <= typosOf(tag));
          // An old name of ours, or the name that another language has.
          if (meant === undefined && ANY_LINK.test(rest))
            context.report({
              loc: locOf(line, indent.length, name.length),
              messageId: 'renamed',
              data: { name, tag: tagsOf(context).codeLink },
            });
          if (meant !== undefined)
            context.report({
              loc: locOf(line, indent.length, name.length),
              messageId: 'misspelled',
              data: { name, tag: meant },
            });
        }
      },
    };
  },
};
