/** A key written more than once in one JSON object, which `JSON.parse` merges into its last copy. */
export type DuplicateJsonKey = {
  /** The JSON Pointer of the object that holds the key, such as `/packages`; `` for the top object. */
  readonly pointer: string;
  readonly key: string;
  readonly count: number;
};

type Cursor = {
  readonly text: string;
  index: number;
};

const WHITESPACE = new Set([' ', '\t', '\n', '\r']);

/**
 * Returns every key written more than once in an object of a JSON text, in the order of the text. The text must
 * be valid JSON: on any other input the result has no meaning.
 */
export function duplicateJsonKeys(text: string): readonly DuplicateJsonKey[] {
  const cursor: Cursor = {
    text,
    index: 0,
  };
  const duplicates: DuplicateJsonKey[] = [];

  readValue({
    cursor,
    pointer: '',
    duplicates,
  });

  return duplicates;
}

type ReadInput = {
  readonly cursor: Cursor;
  readonly pointer: string;
  readonly duplicates: DuplicateJsonKey[];
};

function readValue(input: ReadInput): void {
  skipWhitespace(input.cursor);

  const char = input.cursor.text[input.cursor.index];
  if (char === '{') {
    readObject(input);
    return;
  }
  if (char === '[') {
    readArray(input);
    return;
  }
  if (char === '"') {
    readString(input.cursor);
    return;
  }

  while (input.cursor.index < input.cursor.text.length && !/[\s,\]}]/.test(input.cursor.text[input.cursor.index]!)) {
    input.cursor.index += 1;
  }
}

function readObject(input: ReadInput): void {
  const { cursor } = input;
  const counts = new Map<string, number>();
  cursor.index += 1;
  skipWhitespace(cursor);

  while (cursor.index < cursor.text.length && cursor.text[cursor.index] !== '}') {
    const key = readString(cursor);
    counts.set(key, (counts.get(key) ?? 0) + 1);

    skipWhitespace(cursor);
    cursor.index += 1;
    readValue({
      cursor,
      pointer: `${input.pointer}/${escapePointerToken(key)}`,
      duplicates: input.duplicates,
    });

    skipWhitespace(cursor);
    if (cursor.text[cursor.index] === ',') {
      cursor.index += 1;
      skipWhitespace(cursor);
    }
  }
  cursor.index += 1;

  for (const [key, count] of counts) {
    if (count > 1) {
      input.duplicates.push({
        pointer: input.pointer,
        key,
        count,
      });
    }
  }
}

function readArray(input: ReadInput): void {
  const { cursor } = input;
  cursor.index += 1;
  skipWhitespace(cursor);

  for (let position = 0; cursor.index < cursor.text.length && cursor.text[cursor.index] !== ']'; position += 1) {
    readValue({
      cursor,
      pointer: `${input.pointer}/${position}`,
      duplicates: input.duplicates,
    });

    skipWhitespace(cursor);
    if (cursor.text[cursor.index] === ',') {
      cursor.index += 1;
      skipWhitespace(cursor);
    }
  }
  cursor.index += 1;
}

function readString(cursor: Cursor): string {
  const start = cursor.index;
  cursor.index += 1;

  while (cursor.index < cursor.text.length && cursor.text[cursor.index] !== '"') {
    cursor.index += cursor.text[cursor.index] === '\\' ? 2 : 1;
  }
  cursor.index += 1;

  return JSON.parse(cursor.text.slice(start, cursor.index)) as string;
}

function skipWhitespace(cursor: Cursor): void {
  while (WHITESPACE.has(cursor.text[cursor.index] ?? '')) cursor.index += 1;
}

function escapePointerToken(token: string): string {
  return token.replaceAll('~', '~0').replaceAll('/', '~1');
}

/**
 * Whether a parsed JSON value is an object, not an array or `null`.
 */
export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
