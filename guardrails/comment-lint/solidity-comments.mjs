// Solidity as a language of ESLint, for the rules that read comments only.
//
// There is no parser: the tree is one empty `Program` node, so a rule that looks for code finds nothing here.
// Finding the comments of every Solidity file takes milliseconds, and parsing them takes seconds.

/** Comments and strings together: a `//` in a string is not a comment, and a quote in a comment opens no string. */
export const COMMENT_OR_STRING =
  /\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|"(?:\\(?:\r\n|[\s\S])|[^"\\\r\n])*"|'(?:\\(?:\r\n|[\s\S])|[^'\\\r\n])*'/g;

/** The comments of a Solidity source, in the form that ESLint gives for JavaScript. */
export function solidityComments(text) {
  const comments = [];
  let line = 1;
  let lineStart = 0;
  let position = 0;
  const moveTo = (index) => {
    for (const end of text.slice(position, index).matchAll(/\r\n|\r|\n/g)) {
      line += 1;
      lineStart = position + end.index + end[0].length;
    }
    position = index;
    return { line, column: index - lineStart };
  };

  for (const { 0: source, index } of text.matchAll(COMMENT_OR_STRING)) {
    if (!source.startsWith('/')) continue;
    const isBlock = source.startsWith('/*');
    const range = [index, index + source.length];
    const loc = { start: moveTo(range[0]), end: moveTo(range[1]) };
    // The third slash of `///` is not text. A space in its place keeps the columns right.
    const value = isBlock ? source.slice(2, -2) : source.slice(2).replace(/^\//, ' ');
    comments.push({ type: isBlock ? 'Block' : 'Line', value, range, loc });
  }
  return comments;
}

class CommentsOnly {
  /** @readonly */
  #comments;

  constructor(text, ast, comments) {
    this.text = text;
    this.ast = ast;
    this.lines = text.split(/\r\n|\r|\n/);
    this.#comments = comments;
  }

  getAllComments() {
    return this.#comments;
  }

  getText() {
    return this.text;
  }

  getLoc(node) {
    return node.loc;
  }

  getRange(node) {
    return node.range;
  }

  traverse() {
    return [1, 2].map((phase) => ({ type: 'visit', kind: 1, target: this.ast, phase, args: [this.ast] }));
  }
}

/** A language of ESLint that gives the comments of a file, found by `commentsOf`, and nothing else. */
export const commentsLanguage = (commentsOf) => ({
  fileType: 'text',
  lineStart: 1,
  columnStart: 0,
  nodeTypeKey: 'type',
  validateLanguageOptions() {
    // This language has no option.
  },
  parse({ body }) {
    const start = { line: 1, column: 0 };
    return { ok: true, ast: { type: 'Program', range: [0, body.length], loc: { start, end: start } } };
  },
  createSourceCode({ body }, { ast }) {
    return new CommentsOnly(body, ast, commentsOf(body));
  },
});

export const solidityCommentsLanguage = commentsLanguage(solidityComments);
