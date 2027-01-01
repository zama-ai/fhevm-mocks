// Finds the functions and the variables of a shell script, each with all its lines.
//
// It is not a parser of the shell. It follows the quotes, the here-documents and the parentheses, and when it does not
// find the end of a declaration, it says so: a part that is left out would change without anybody being told.

/** Reads a script character by character, from `line` and `column`. Gives the state at the start of each line. */
function* statesOf(lines, line = 0, column = 0) {
  let quote;
  let hereDocument;
  let depth = 0;
  for (let index = line; index < lines.length; index += 1) {
    const text = lines[index];
    yield { index, isInText: quote !== undefined || hereDocument !== undefined, depth };
    if (hereDocument !== undefined) {
      if ((hereDocument.hasTabs ? text.replace(/^\t+/, '') : text) === hereDocument.word) hereDocument = undefined;
      continue;
    }
    let next;
    for (let at = index === line ? column : 0; at < text.length; at += 1) {
      const character = text[at];
      if (quote === "'") {
        if (character === "'") quote = undefined;
      } else if (character === '\\') {
        at += 1;
      } else if (quote === '"') {
        if (character === '"') quote = undefined;
      } else if (character === "'" || character === '"') {
        quote = character;
      } else if (character === '#' && (at === 0 || /[\s;(]/.test(text[at - 1]))) {
        break;
      } else if (character === '(') {
        depth += 1;
      } else if (character === ')') {
        depth -= 1;
      } else if (text.startsWith('<<<', at)) {
        at += 2;
      } else if (text.startsWith('<<', at)) {
        const [, tabs, , word] = /^<<(-?)\s*(['"]?)([A-Za-z_]\w*)\2/.exec(text.slice(at)) ?? [];
        if (word !== undefined) next = { word, hasTabs: tabs === '-' };
        at += 1;
      }
    }
    hereDocument = next;
  }
  yield { index: lines.length, isInText: quote !== undefined || hereDocument !== undefined, depth, isEnd: true };
}

/** The line after a value that starts at `column`, or undefined when its end is not found. */
function endOfValue(lines, index, column) {
  for (const state of statesOf(lines, index, column)) {
    if (state.index === index || state.isInText || state.depth > 0) continue;
    if (lines[state.index - 1].endsWith('\\') && !state.isEnd) continue;
    return state.index;
  }
  return undefined;
}

/** The line after the body of a function: the first `}` or `)` in the first column that is not in a text. */
function endOfFunction(lines, index) {
  if (/\{.*[;\s]\}\s*(?:#.*)?$|\)\s*\(.*\)\s*$/.test(lines[index])) return index + 1;
  for (const state of statesOf(lines, index))
    if (state.index > index && !state.isInText && !state.isEnd && /^[})]/.test(lines[state.index]))
      return state.index + 1;
  return undefined;
}

/** The declarations of a script, as `{ name, index, end }`: `end` is undefined when it was not found. */
export function shellBlocks(lines) {
  const inText = new Set([...statesOf(lines)].filter(({ isInText }) => isInText).map(({ index }) => index));
  return lines.flatMap((line, index) => {
    if (inText.has(index)) return [];
    const [, first, second] = /^(?:function\s+)?([\w-]+)\s*\(\)|^function\s+([\w-]+)/.exec(line) ?? [];
    if (first !== undefined || second !== undefined)
      return [{ name: first ?? second, index, end: endOfFunction(lines, index) }];
    const variable = /^(?:(?:readonly|export)\s+|(?:declare|typeset)\s+(?:-\w+\s+)*)?([A-Za-z_]\w*)\+?=/.exec(line);
    if (variable === null) return [];
    return [{ name: variable[1], index, end: endOfValue(lines, index, variable[0].length) }];
  });
}
