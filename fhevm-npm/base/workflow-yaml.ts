// A reader of the block-style YAML subset that the GitHub workflows of this repository use: mappings, sequences,
// block scalars (`|`, `>`, with `-`/`+`), plain and quoted scalars, `[a, b]` and `{}` on one line, full-line and
// trailing comments. Anything else (anchors, aliases, tags, multi-line flow, a document marker) throws: a check that
// reads a workflow through it says "not decided" rather than judge a file it misread. fhevm-npm has no YAML
// dependency, and a workflow check needs only jobs, needs, steps and their scalars.

export type YamlValue = string | null | readonly YamlValue[] | { readonly [key: string]: YamlValue };

type Line = { readonly number: number; readonly indent: number; readonly text: string };

export class WorkflowYamlError extends Error {}

/** Parses the text of one workflow file into plain values; every scalar stays a string, or null. */
export function parseWorkflowYaml(source: string): YamlValue {
  const raw = source.split('\n');
  const lines: Line[] = [];
  raw.forEach((text, index) => {
    if (/^\s*(#.*)?$/.test(text)) return;
    if (/^(---|\.\.\.)\s*$/.test(text)) throw new WorkflowYamlError(`line ${index + 1}: a document marker`);
    if (text.includes('\t')) throw new WorkflowYamlError(`line ${index + 1}: a tab`);
    lines.push({ number: index + 1, indent: text.length - text.trimStart().length, text: text.trimStart() });
  });
  const state = { at: 0 };
  if (lines.length === 0) return null;
  const value = parseBlock(lines, raw, state, lines[0]?.indent ?? 0);
  if (state.at < lines.length) {
    throw new WorkflowYamlError(`line ${lines[state.at]?.number ?? 0}: indentation the reader cannot place`);
  }
  return value;
}

function parseBlock(lines: readonly Line[], raw: readonly string[], state: { at: number }, indent: number): YamlValue {
  const first = lines[state.at];
  if (first === undefined) return null;
  return first.text.startsWith('- ') || first.text === '-'
    ? parseSequence(lines, raw, state, indent)
    : parseMapping(lines, raw, state, indent);
}

function parseSequence(lines: readonly Line[], raw: readonly string[], state: { at: number }, indent: number) {
  const items: YamlValue[] = [];
  for (let line = lines[state.at]; line !== undefined && line.indent === indent; line = lines[state.at]) {
    if (!(line.text.startsWith('- ') || line.text === '-')) break;
    const rest = line.text === '-' ? '' : line.text.slice(2).trimStart();
    const itemIndent = line.indent + (line.text.length - rest.length);
    if (rest === '') {
      state.at++;
      const next = lines[state.at];
      items.push(next !== undefined && next.indent > indent ? parseBlock(lines, raw, state, next.indent) : null);
    } else if (isMappingEntry(rest)) {
      // `- key: value` opens a mapping whose keys sit at the column of `key`.
      const replaced: Line[] = [...lines];
      replaced[state.at] = { number: line.number, indent: itemIndent, text: rest };
      items.push(parseMapping(replaced, raw, state, itemIndent));
    } else {
      state.at++;
      items.push(scalar(rest, line.number));
    }
  }
  return items;
}

function parseMapping(lines: readonly Line[], raw: readonly string[], state: { at: number }, indent: number) {
  const mapping: Record<string, YamlValue> = {};
  for (let line = lines[state.at]; line !== undefined && line.indent === indent; line = lines[state.at]) {
    const entry = mappingEntry(line.text);
    if (entry === undefined) throw new WorkflowYamlError(`line ${line.number}: not a key: value`);
    const [key, rest] = entry;
    if (Object.hasOwn(mapping, key)) throw new WorkflowYamlError(`line ${line.number}: the key '${key}' twice`);
    state.at++;
    if (/^[|>][-+]?\s*(#.*)?$/.test(rest)) {
      mapping[key] = blockScalar(lines, raw, state, line, rest);
    } else if (rest === '' || rest.startsWith('#')) {
      const next = lines[state.at];
      if (next !== undefined && next.indent > indent) mapping[key] = parseBlock(lines, raw, state, next.indent);
      // A sequence may sit at the column of its key.
      else if (next !== undefined && next.indent === indent && next.text.startsWith('- ')) {
        mapping[key] = parseSequence(lines, raw, state, indent);
      } else mapping[key] = null;
    } else {
      mapping[key] = scalar(rest, line.number);
    }
  }
  return mapping;
}

/** The text of a `|` or `>` block: every raw line more indented than its key, blank lines kept. */
function blockScalar(lines: readonly Line[], raw: readonly string[], state: { at: number }, key: Line, header: string) {
  const body: string[] = [];
  let end = key.number; // raw index of the first line after the key
  const next = lines[state.at];
  if (next === undefined || next.indent <= key.indent) return '';
  const contentIndent = next.indent;
  while (end < raw.length) {
    const text = raw[end] ?? '';
    const indent = text.length - text.trimStart().length;
    if (text.trim() !== '' && indent < contentIndent) break;
    body.push(text.slice(contentIndent));
    end++;
  }
  while (state.at < lines.length && (lines[state.at]?.number ?? 0) <= end) state.at++;
  while (body.length > 0 && body[body.length - 1]?.trim() === '') body.pop();
  const folded = header.startsWith('>') ? body.join(' ') : body.join('\n');
  return header.includes('-') ? folded : `${folded}\n`;
}

function isMappingEntry(text: string): boolean {
  return mappingEntry(text) !== undefined;
}

/** `key: value` or `key:`, with a plain or quoted key; undefined for anything else. */
function mappingEntry(text: string): readonly [string, string] | undefined {
  const quoted = /^(['"])(.*?)\1:(?:\s+(.*))?$/.exec(text);
  if (quoted) return [quoted[2] ?? '', (quoted[3] ?? '').trim()];
  const plain = /^([^\s#'"[\]{}&*!|>-][^:#]*?|-[^\s:#][^:#]*?):(?:\s+(.*))?$/.exec(text);
  if (plain) return [(plain[1] ?? '').trim(), (plain[2] ?? '').trim()];
  return undefined;
}

/** A scalar on one line: quoted, `[a, b]`, `{}`, or plain, its trailing comment dropped. */
function scalar(text: string, number: number): YamlValue {
  if (/^[&*!]/.test(text)) throw new WorkflowYamlError(`line ${number}: an anchor, alias or tag`);
  if (text.startsWith("'")) {
    const match = /^'((?:[^']|'')*)'\s*(#.*)?$/.exec(text);
    if (!match) throw new WorkflowYamlError(`line ${number}: a single-quoted scalar on more than one line`);
    return (match[1] ?? '').replaceAll("''", "'");
  }
  if (text.startsWith('"')) {
    const match = /^("(?:[^"\\]|\\.)*")\s*(#.*)?$/.exec(text);
    if (!match) throw new WorkflowYamlError(`line ${number}: a double-quoted scalar on more than one line`);
    return JSON.parse(match[1] ?? '""') as string;
  }
  if (text.startsWith('{')) {
    if (/^\{\s*\}\s*(#.*)?$/.test(text)) return {};
    throw new WorkflowYamlError(`line ${number}: a flow mapping`);
  }
  if (text.startsWith('[')) {
    const match = /^\[(.*)\]\s*(#.*)?$/.exec(text);
    if (!match) throw new WorkflowYamlError(`line ${number}: a flow sequence on more than one line`);
    const inner = (match[1] ?? '').trim();
    return inner === '' ? [] : inner.split(',').map((item) => scalar(item.trim(), number));
  }
  const plain = text.replace(/\s+#.*$/, '').trim();
  return plain === '' || plain === '~' || plain === 'null' ? null : plain;
}
