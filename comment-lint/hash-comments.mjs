// The comments that start with `#`, as in YAML, shell and Makefiles, as a language of ESLint.

import { commentsLanguage } from './solidity-comments.mjs';

/**
 * The comments of a source, in the form that ESLint gives for JavaScript.
 *
 * After code, a `#` can also be inside a string, and only a parser of each language could tell. So there it counts
 * only when a tag follows, even after a sentence: a tag that no rule reads would look like a protection and give none.
 */
export function hashComments(text) {
  const comments = [];
  let start = 0;
  for (const [index, line] of text.split('\n').entries()) {
    const column = /^\s*#/.test(line) ? line.indexOf('#') : line.search(/(?<=\s)#(?=.*@[A-Za-z])/);
    if (column !== -1) {
      const source = line.slice(column).replace(/\r$/, '');
      const isHashbang = index === 0 && source.startsWith('#!');
      comments.push({
        type: isHashbang ? 'Shebang' : 'Line',
        value: source.slice(1).replace(/^#+/, (more) => ' '.repeat(more.length)),
        markerLength: 1,
        range: [start + column, start + column + source.length],
        loc: { start: { line: index + 1, column }, end: { line: index + 1, column: column + source.length } },
      });
    }
    start += line.length + 1;
  }
  return comments;
}

export const hashCommentsLanguage = commentsLanguage(hashComments);
