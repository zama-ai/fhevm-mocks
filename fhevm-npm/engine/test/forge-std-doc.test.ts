import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import type { ApiConstant, ApiContract, ApiError, ApiFunction, ApiType } from '../base/forge-std-api.ts';
import {
  EMPTY_DOC,
  type FlagDefinition,
  apiDigest,
  groupIdOf,
  planReferenceFiles,
  renderFlagsPage,
  syncForgeStdDoc,
} from '../base/forge-std-doc.ts';
import { syncForgeStdDocCommand } from '../commands/sync-forge-std-doc.ts';

////////////////////////////////////////////////////////////////////////////////
// The source side: what the AST gives
////////////////////////////////////////////////////////////////////////////////

const SOURCE = 'pkg/src/StdFhevmEncrypt.sol';

function apiFunction(overrides: Partial<ApiFunction> = {}): ApiFunction {
  return {
    name: 'encryptBool',
    signature: 'encryptBool(bool)',
    declaration: 'function encryptBool(bool value) internal returns (externalEbool handle, bytes memory proof)',
    visibility: 'internal',
    stateMutability: 'nonpayable',
    parameters: [{ name: 'value', type: 'bool' }],
    returns: [
      { name: 'handle', type: 'externalEbool' },
      { name: 'proof', type: 'bytes memory' },
    ],
    line: 23,
    natspec: {},
    apiTag: 'encrypt.encryptBool',
    ...overrides,
  };
}

function untagged(overrides: Partial<ApiFunction> = {}): ApiFunction {
  const { apiTag: _apiTag, ...fn } = apiFunction(overrides);
  return fn;
}

function contract(functions: readonly ApiFunction[]): ApiContract {
  return { name: 'StdFhevmEncrypt', source: SOURCE, abstract: true, functions, natspec: {} };
}

////////////////////////////////////////////////////////////////////////////////
// The reference side: what the JSON holds
////////////////////////////////////////////////////////////////////////////////

const PATH = 'encrypt/encryptBool.json';

type Overload = {
  visibility: string;
  stateMutability: string;
  parameters: { name: string; type: string; description: string }[];
  returns: { name: string; type: string; description: string }[];
};

function overload(overrides: Partial<Overload> = {}): Overload {
  return {
    visibility: 'internal',
    stateMutability: 'nonpayable',
    parameters: [{ name: 'value', type: 'bool', description: 'The cleartext.' }],
    returns: [
      { name: 'handle', type: 'externalEbool', description: 'The encrypted value.' },
      { name: 'proof', type: 'bytes memory', description: 'Its input proof.' },
    ],
    ...overrides,
  };
}

function referenceApi(overloads: readonly Overload[] = [overload()]) {
  return { contract: 'StdFhevmEncrypt', source: SOURCE, name: 'encryptBool', overloads };
}

const EXAMPLE =
  'contract X {\n    // [!region example]\n    function test_x() public {\n        encryptBool(true);\n    }\n' +
  '    // [!endregion example]\n}\n';
const GOOD_EXAMPLE = { path: 'test/examples/encrypt/Good.t.sol', region: 'example' };
const EXAMPLES = { 'test/examples/encrypt/Good.t.sol': EXAMPLE };

/** A doc that passes the strict check for the given api. */
function writtenDoc(api: unknown) {
  return {
    ...EMPTY_DOC,
    reviewedApi: apiDigest(api),
    summary: 'Encrypts a bool.',
    description: 'Encrypts `value`.',
    examples: [GOOD_EXAMPLE],
  };
}

/** A reference file that passes every check against `apiFunction()`. */
function documented(api: ReturnType<typeof referenceApi> = referenceApi(), doc: unknown = writtenDoc(api)) {
  return { $schema: '../function.schema.json', id: 'encrypt.encryptBool', api, doc };
}

function plan(input: {
  readonly functions?: readonly ApiFunction[];
  readonly types?: readonly ApiType[];
  readonly existing?: ReadonlyMap<string, unknown>;
  readonly unreadable?: readonly string[];
  readonly examples?: Readonly<Record<string, string>>;
  readonly accept?: readonly string[];
  readonly groupTitles?: Readonly<Record<string, unknown>> | 'missing';
  readonly docPages?: readonly string[];
  readonly externalTypes?: Readonly<Record<string, string>>;
  readonly errors?: readonly ApiError[];
  readonly constants?: readonly ApiConstant[];
  readonly buildWrittenConstants?: readonly string[];
  readonly flags?: Readonly<Record<string, unknown>>;
}) {
  return planReferenceFiles({
    contracts: [contract(input.functions ?? [apiFunction()])],
    types: input.types ?? [],
    errors: input.errors ?? [],
    constants: input.constants ?? [],
    ...(input.flags === undefined ? {} : { flags: input.flags }),
    existing: input.existing ?? new Map(),
    unreadable: new Set(input.unreadable ?? []),
    readExample: (path) => (input.examples ?? (EXAMPLES as Readonly<Record<string, string>>))[path],
    accept: new Set(input.accept ?? []),
    ...(input.groupTitles === undefined ? {} : { groupTitles: input.groupTitles }),
    ...(input.docPages === undefined ? {} : { docPages: new Set(input.docPages) }),
    ...(input.externalTypes === undefined ? {} : { externalTypes: input.externalTypes }),
    ...(input.buildWrittenConstants === undefined
      ? {}
      : { buildWrittenConstants: new Set(input.buildWrittenConstants) }),
  });
}

const withFile = (file: unknown) => new Map([[PATH, file]]);

/** The violations as they are printed: `<file>: <message>`, or the message alone. */
function messages(result: { readonly violations: readonly { file?: string; message: string }[] }): readonly string[] {
  return result.violations.map(({ file, message }) => (file === undefined ? message : `${file}: ${message}`));
}

////////////////////////////////////////////////////////////////////////////////
// The tag: which functions are API
////////////////////////////////////////////////////////////////////////////////

test('the group of a contract is its name without the StdFhevm prefix, starting in lower case', () => {
  assert.equal(groupIdOf('StdFhevmEncrypt'), 'encrypt');
  assert.equal(groupIdOf('StdFhevmDecryptPublic'), 'decryptPublic');
  assert.equal(groupIdOf('Other'), 'other');
});

test('a non-private function without an API tag is a violation, and gets no reference file', () => {
  const result = plan({ functions: [untagged()] });

  assert.deepEqual(messages(result), [
    `${SOURCE}:23 StdFhevmEncrypt.encryptBool is internal and has no '/// @custom:api encrypt.encryptBool' tag: ` +
      "tag it and document it in the reference, or make it private with a '_' prefix",
  ]);
  assert.deepEqual(result.files, []);
});

test('a tag must name the reference id of its function', () => {
  const result = plan({ functions: [apiFunction({ apiTag: 'encrypt.other' })] });

  assert.deepEqual(messages(result), [
    `${SOURCE}:23 StdFhevmEncrypt.encryptBool is tagged 'encrypt.other', but its reference id is 'encrypt.encryptBool': fix the tag`,
  ]);
  assert.deepEqual(result.files, []);
});

test('a reference file with no tagged function behind it is a violation, and is never deleted', () => {
  const result = plan({ functions: [untagged()], existing: withFile(documented()) });

  assert.ok(
    messages(result).includes(
      `${PATH}: no tagged API element of forge-fhevm-std has this id: tag the element, or delete the file (a breaking change)`,
    ),
  );
  assert.deepEqual(result.files, []);
});

////////////////////////////////////////////////////////////////////////////////
// Scaffold: a new tagged function
////////////////////////////////////////////////////////////////////////////////

test('a tagged function with no file gets a scaffold: its api from the source, every text empty', () => {
  const result = plan({});

  assert.equal(result.files.length, 1);
  assert.equal(result.files[0]?.change, 'create');
  assert.deepEqual(result.files[0]?.content, {
    $schema: '../function.schema.json',
    id: 'encrypt.encryptBool',
    api: referenceApi([
      overload({
        parameters: [{ name: 'value', type: 'bool', description: '' }],
        returns: [
          { name: 'handle', type: 'externalEbool', description: '' },
          { name: 'proof', type: 'bytes memory', description: '' },
        ],
      }),
    ]),
    doc: EMPTY_DOC,
  });
  assert.deepEqual(messages(result), [
    `${PATH}: encryptBool(bool): parameter 'value' has no description`,
    `${PATH}: encryptBool(bool): return value 'handle' has no description`,
    `${PATH}: encryptBool(bool): return value 'proof' has no description`,
    `${PATH}: doc.summary is empty`,
    `${PATH}: doc.description is empty`,
    `${PATH}: doc.examples is empty: every page shows at least one compiled example`,
    `${PATH}: the doc was never reviewed against this api: update it, then run 'fhevm-npm sync forge-std-doc --accept encrypt.encryptBool'`,
  ]);
});

////////////////////////////////////////////////////////////////////////////////
// The reference is the truth: the source must match it
////////////////////////////////////////////////////////////////////////////////

test('a documented function whose source matches its reference passes, and its file is left alone', () => {
  const result = plan({ existing: withFile(documented()) });

  assert.deepEqual(messages(result), []);
  assert.equal(result.files[0]?.change, 'none');
});

test('a source that no longer matches its reference fails, and the reference is never rewritten', () => {
  const result = plan({
    functions: [apiFunction({ parameters: [{ name: 'flag', type: 'bool' }] })],
    existing: withFile(documented()),
  });

  assert.deepEqual(messages(result), [
    `${PATH}: encryptBool(bool): parameter 1 is 'bool flag' in the source, 'bool value' in the reference`,
  ]);
  assert.equal(result.files[0]?.change, 'none');
  assert.deepEqual(result.files[0]?.content, documented());
});

test('visibility, mutability, return values and the identity fields are compared too', () => {
  const result = plan({
    functions: [
      apiFunction({
        visibility: 'public',
        stateMutability: 'view',
        returns: [{ name: 'handle', type: 'externalEbool' }],
      }),
    ],
    existing: withFile(documented({ ...referenceApi(), contract: 'StdFhevmOther', source: 'pkg/src/Other.sol' })),
  });

  assert.deepEqual(messages(result), [
    `${PATH}: api.contract is 'StdFhevmEncrypt' in the source, 'StdFhevmOther' in the reference`,
    `${PATH}: api.source is '${SOURCE}' in the source, 'pkg/src/Other.sol' in the reference`,
    `${PATH}: encryptBool(bool): visibility is 'public' in the source, 'internal' in the reference`,
    `${PATH}: encryptBool(bool): stateMutability is 'view' in the source, 'nonpayable' in the reference`,
    `${PATH}: encryptBool(bool): 1 return value(s) in the source, 2 in the reference`,
  ]);
});

test('an overload is matched by its parameter types; one on either side only is a violation', () => {
  const uint8Overload = overload({ parameters: [{ name: 'x', type: 'uint8', description: 'An x.' }] });
  const added = plan({
    functions: [apiFunction(), apiFunction({ parameters: [{ name: 'x', type: 'uint16' }], line: 40 })],
    existing: withFile(documented(referenceApi([overload(), uint8Overload]))),
  });

  assert.deepEqual(messages(added), [
    `${PATH}: api.overloads declares encryptBool(uint8), which no tagged function of the source has: ` +
      'implement it, or remove it from the reference (a breaking change)',
    `${PATH}: the source has encryptBool(uint16) (${SOURCE}:40), which api.overloads does not declare: add it to the reference`,
  ]);
});

test('data locations do not make two overloads differ, but are compared as part of the type', () => {
  const result = plan({
    functions: [apiFunction({ parameters: [{ name: 'value', type: 'bool memory' }] })],
    existing: withFile(documented()),
  });

  assert.deepEqual(messages(result), [
    `${PATH}: encryptBool(bool): parameter 1 is 'bool memory value' in the source, 'bool value' in the reference`,
  ]);
});

test('the digest covers the signature, not the descriptions', () => {
  const api = referenceApi();
  const reworded = referenceApi([
    overload({ parameters: [{ name: 'value', type: 'bool', description: 'Another text.' }] }),
  ]);
  const renamed = referenceApi([overload({ parameters: [{ name: 'flag', type: 'bool', description: 'x' }] })]);

  assert.equal(apiDigest(api), apiDigest(reworded));
  assert.notEqual(apiDigest(api), apiDigest(renamed));
  assert.equal(apiDigest({ b: 1, a: 2 }), apiDigest({ a: 2, b: 1 }), 'the order of the keys does not matter');
});

test('a changed api needs its doc reviewed and accepted again', () => {
  const doc = writtenDoc(referenceApi());
  const changed = referenceApi([overload({ parameters: [{ name: 'flag', type: 'bool', description: 'The flag.' }] })]);

  const result = plan({
    functions: [apiFunction({ parameters: [{ name: 'flag', type: 'bool' }] })],
    existing: withFile(documented(changed, doc)),
  });

  assert.deepEqual(messages(result), [
    `${PATH}: its api changed since its doc was reviewed: update the doc, then run 'fhevm-npm sync forge-std-doc --accept encrypt.encryptBool'`,
  ]);
});

////////////////////////////////////////////////////////////////////////////////
// --accept
////////////////////////////////////////////////////////////////////////////////

test('a value with no name is named by its position in a missing description', () => {
  const api = referenceApi([overload({ returns: [{ name: '', type: 'TypedValue memory', description: '' }] })]);
  const result = plan({
    functions: [apiFunction({ returns: [{ name: '', type: 'TypedValue memory' }] })],
    existing: withFile(documented(api)),
  });

  assert.deepEqual(messages(result), [`${PATH}: encryptBool(bool): return value 1 has no description`]);
});

test('--accept records the digest of the api in the file, and changes nothing else', () => {
  const api = referenceApi();
  const doc = { ...writtenDoc(api), reviewedApi: undefined };
  const result = plan({ existing: withFile(documented(api, doc)), accept: ['encrypt.encryptBool'] });

  assert.deepEqual(messages(result), []);
  assert.equal(result.files[0]?.change, 'update');
  assert.deepEqual(result.files[0]?.content, documented(api, { ...doc, reviewedApi: apiDigest(api) }));
});

test('--accept is refused for a missing file, an api that does not match the source, or an incomplete doc', () => {
  const accept = ['encrypt.encryptBool'];
  const refused = (result: ReturnType<typeof plan>, reason: string) => {
    assert.ok(messages(result).includes(`--accept encrypt.encryptBool: ${reason}`), messages(result).join('\n'));
    assert.notEqual(result.files[0]?.change, 'update');
  };

  refused(
    plan({ accept }),
    "its file does not exist yet: run 'fhevm-npm sync forge-std-doc', write the doc, then accept it",
  );

  const unreviewed = { ...writtenDoc(referenceApi()), reviewedApi: undefined };
  refused(
    plan({
      functions: [apiFunction({ parameters: [{ name: 'flag', type: 'bool' }] })],
      existing: withFile(documented(referenceApi(), unreviewed)),
      accept,
    }),
    'its api does not match the source: fix the reference or the source first, then accept it',
  );

  refused(
    plan({ existing: withFile(documented(referenceApi(), { ...EMPTY_DOC })), accept }),
    'its doc is incomplete: write its summary, description, examples and every parameter and return description first',
  );

  const noDescription = referenceApi([overload({ parameters: [{ name: 'value', type: 'bool', description: ' ' }] })]);
  refused(
    plan({
      existing: withFile(documented(noDescription, { ...writtenDoc(noDescription), reviewedApi: undefined })),
      accept,
    }),
    'its doc is incomplete: write its summary, description, examples and every parameter and return description first',
  );
});

test('--accept on a file with no api object is refused, not thrown on', () => {
  const result = plan({
    existing: withFile({ doc: { ...writtenDoc(undefined), reviewedApi: undefined } }),
    accept: ['encrypt.encryptBool'],
  });

  assert.ok(messages(result).includes(`${PATH}: api is not { contract, source, name, overloads }: fix it by hand`));
  assert.ok(
    messages(result).includes(
      '--accept encrypt.encryptBool: its api does not match the source: fix the reference or the source first, then accept it',
    ),
  );
});

test('accepting an id that no tagged function has is a violation', () => {
  assert.ok(
    messages(plan({ accept: ['encrypt.nothing'] })).includes(
      "--accept names 'encrypt.nothing', which no tagged API element has",
    ),
  );
});

////////////////////////////////////////////////////////////////////////////////
// Files that cannot be read
////////////////////////////////////////////////////////////////////////////////

test('a file that does not parse is never planned, so never overwritten, and not reported as missing', () => {
  const result = plan({ unreadable: [PATH] });

  assert.deepEqual(result.files, []);
  assert.deepEqual(messages(result), []);
});

test('a file whose top level or doc is not an object is reported and never rewritten', () => {
  for (const existing of [null, [], { doc: 'prose' }, { doc: null }]) {
    const result = plan({ existing: withFile(existing) });

    assert.deepEqual(result.files, [], JSON.stringify(existing));
    assert.deepEqual(messages(result), [
      `${PATH}: not a reference file: the file and its doc must be JSON objects: fix it by hand`,
    ]);
  }
});

test('an api whose overloads are not a list is reported, not thrown on', () => {
  const result = plan({ existing: withFile(documented({ ...referenceApi(), overloads: 'none' } as never)) });

  assert.ok(messages(result).includes(`${PATH}: api is not { contract, source, name, overloads }: fix it by hand`));
});

////////////////////////////////////////////////////////////////////////////////
// The hand-written doc
////////////////////////////////////////////////////////////////////////////////

test('the doc may name only functions that exist, and examples whose region exists', () => {
  const api = referenceApi();
  const doc = {
    ...writtenDoc(api),
    related: ['encrypt.encryptNothing'],
    examples: [
      GOOD_EXAMPLE,
      { path: 'test/examples/encrypt/Missing.t.sol', region: 'example' },
      { path: 'test/examples/encrypt/Good.t.sol', region: 'other' },
    ],
  };

  assert.deepEqual(messages(plan({ existing: withFile(documented(api, doc)) })), [
    `${PATH}: related names 'encrypt.encryptNothing', which no reference file holds`,
    `${PATH}: example 'test/examples/encrypt/Missing.t.sol' does not exist`,
    `${PATH}: example 'test/examples/encrypt/Good.t.sol' has no '// [!region other]' … '// [!endregion other]'`,
  ]);
});

test('an example region that is empty, or never calls the function, is a violation', () => {
  const api = referenceApi();
  const doc = {
    ...writtenDoc(api),
    examples: [
      { path: 'test/examples/encrypt/Empty.t.sol', region: 'example' },
      { path: 'test/examples/encrypt/Other.t.sol', region: 'example' },
    ],
  };

  const result = plan({
    existing: withFile(documented(api, doc)),
    examples: {
      'test/examples/encrypt/Empty.t.sol': '// [!region example]\n\n// [!endregion example]\n',
      'test/examples/encrypt/Other.t.sol': '// [!region example]\nencryptUint8(1);\n// [!endregion example]\n',
    },
  });

  assert.deepEqual(messages(result), [
    `${PATH}: example 'test/examples/encrypt/Empty.t.sol' region 'example' never calls encryptBool(`,
    `${PATH}: example 'test/examples/encrypt/Other.t.sol' region 'example' never calls encryptBool(`,
  ]);
});

test('a doc of the wrong shape is reported, not thrown on', () => {
  const api = referenceApi();
  const doc = { ...writtenDoc(api), related: [3], examples: ['test/examples/encrypt/X.t.sol', { file: 'x' }] };

  assert.deepEqual(messages(plan({ existing: withFile(documented(api, doc)) })), [
    `${PATH}: doc.related[0] is not a function id`,
    `${PATH}: doc.examples[0] is not { path, region }`,
    `${PATH}: doc.examples[1] is not { path, region }`,
  ]);
});

////////////////////////////////////////////////////////////////////////////////
// syncForgeStdDoc, over a temporary workspace
////////////////////////////////////////////////////////////////////////////////

const REAL_SCHEMA = join(import.meta.dirname, '../../../foundry/forge-fhevm-std/reference/function.schema.json');
const FILE = `foundry/forge-fhevm-std/reference/${PATH}`;
const REAL_TYPE_SCHEMA = join(import.meta.dirname, '../../../foundry/forge-fhevm-std/reference/type.schema.json');
/** Fixed for the vector of the digest test; the docs-site asserts the same value. */
const DIGEST_VECTOR_VALUE = 'sha256-McupDNtSEc/Fn8TReA0dyhEuyTzELNNZtCrf2thK7Kw=';

function workspace(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-forge-std-doc-'));
  const reference = join(root, 'foundry/forge-fhevm-std/reference');
  mkdirSync(join(reference, 'encrypt'), { recursive: true });
  mkdirSync(join(root, 'foundry/forge-fhevm-std/test/examples/encrypt'), { recursive: true });
  copyFileSync(REAL_SCHEMA, join(reference, 'function.schema.json'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const readApi = () => ({
  package: 'foundry/forge-fhevm-std',
  contracts: [contract([apiFunction()])],
  types: [],
  violations: [`${SOURCE}:7 StdFhevmEncrypt._x is internal and starts with "_"`],
});

async function inWorkspace(files: Readonly<Record<string, string>>, body: (root: string) => Promise<void>) {
  const root = workspace(files);
  try {
    await body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('sync leaves a file that does not parse as it is, and says only that it does not parse', async () => {
  const broken = '{ "doc": { "summary": "Hand-written", } }';
  await inWorkspace({ [FILE]: broken }, async (root) => {
    const result = await syncForgeStdDoc({ workspaceRoot: root, check: false, accept: [], readApi });

    assert.equal(readFileSync(join(root, FILE), 'utf8'), broken);
    const about = result.violations.filter((v) => v.startsWith(`${FILE}:`));
    assert.equal(about.length, 1);
    assert.match(about[0] ?? '', /: not valid JSON \(/);
  });
});

test('sync scaffolds a missing file; --check says it is missing; paths are from the workspace root', async () => {
  await inWorkspace({}, async (root) => {
    const check = await syncForgeStdDoc({ workspaceRoot: root, check: true, accept: [], readApi });
    assert.ok(
      check.violations.includes(
        `foundry/forge-fhevm-std/${SOURCE}:7 StdFhevmEncrypt._x is internal and starts with "_"`,
      ),
    );
    assert.ok(check.violations.includes(`${FILE}: missing: run 'fhevm-npm sync forge-std-doc' to scaffold it`));

    await syncForgeStdDoc({ workspaceRoot: root, check: false, accept: [], readApi });
    const scaffold = JSON.parse(readFileSync(join(root, FILE), 'utf8')) as { id: string };
    assert.equal(scaffold.id, 'encrypt.encryptBool');

    const accept = await syncForgeStdDoc({ workspaceRoot: root, check: false, accept: ['encrypt.nothing'], readApi });
    assert.ok(accept.violations.includes("--accept names 'encrypt.nothing', which no tagged API element has"));
  });
});

test('sync validates every file against the real schema', async () => {
  const doc = {
    ...EMPTY_DOC,
    callouts: [{ kind: 'info', markdown: 'x' }],
    examples: [
      { path: 'test/examples/a/b/C.t.sol', region: 'example' },
      { path: 'test/examples/encrypt', region: 'example' },
    ],
  };
  await inWorkspace({ [FILE]: JSON.stringify({ ...documented(referenceApi(), doc), extra: 1 }) }, async (root) => {
    const result = await syncForgeStdDoc({ workspaceRoot: root, check: true, accept: [], readApi });

    const has = (prefix: string) => result.violations.some((v) => v.startsWith(`${FILE}: ${prefix}`));
    assert.ok(has('/ must NOT have additional properties'), result.violations.join('\n'));
    assert.ok(has('/doc/callouts/0/kind '));
    assert.ok(has('/doc/examples/0/path '));
    assert.ok(result.violations.includes(`${FILE}: example 'test/examples/encrypt' does not exist`));
  });
});

test('sync --accept writes the digest and keeps the rest of the file', async () => {
  const api = referenceApi();
  const doc = { ...writtenDoc(api), reviewedApi: undefined };
  await inWorkspace(
    {
      [FILE]: JSON.stringify(documented(api, doc)),
      'foundry/forge-fhevm-std/test/examples/encrypt/Good.t.sol': EXAMPLE,
    },
    async (root) => {
      const result = await syncForgeStdDoc({
        workspaceRoot: root,
        check: false,
        accept: ['encrypt.encryptBool'],
        readApi,
      });

      assert.deepEqual(
        result.violations.filter((v) => v.startsWith(FILE)),
        [],
      );
      assert.deepEqual(
        JSON.parse(readFileSync(join(root, FILE), 'utf8')),
        documented(api, { ...doc, reviewedApi: apiDigest(api) }),
      );
    },
  );
});

test('the command refuses --check with --accept, and reads nothing', async () => {
  const errors: string[] = [];
  const error = console.error;
  const exitCode = process.exitCode;
  console.error = (line: string) => errors.push(line);
  try {
    await syncForgeStdDocCommand({ workspaceRoot: '/nonexistent', check: true, accept: ['encrypt.encryptBool'] });
    assert.equal(process.exitCode, 1);
    assert.deepEqual(errors, ['❌ --accept records a review, so it writes: it cannot be combined with --check.']);
  } finally {
    console.error = error;
    process.exitCode = exitCode;
  }
});

////////////////////////////////////////////////////////////////////////////////
// Types: the structs and enums of the API
////////////////////////////////////////////////////////////////////////////////

const TYPE_SOURCE = 'pkg/src/TypedValue.sol';
const TYPE_PATH = 'types/TypedValue.json';
const TYPE_EXAMPLE = '// [!region tv]\nTypedValue memory v = tvBool(true);\n// [!endregion tv]\n';

function apiType(overrides: Partial<ApiType> = {}): ApiType {
  return {
    kind: 'struct',
    name: 'TypedValue',
    source: TYPE_SOURCE,
    line: 4,
    apiTag: 'types.TypedValue',
    fields: [
      { name: '_t', type: 'uint8' },
      { name: '_v', type: 'uint256' },
    ],
    members: [],
    ...overrides,
  };
}

function untaggedType(overrides: Partial<ApiType> = {}): ApiType {
  const { apiTag: _apiTag, ...type } = apiType(overrides);
  return type;
}

type TypeApi = {
  kind: string;
  name: string;
  source: string;
  fields: { name: string; type: string; description: string }[];
  members: { name: string; description: string }[];
};

function typeApi(overrides: Partial<TypeApi> = {}): TypeApi {
  return { kind: 'struct', name: 'TypedValue', source: TYPE_SOURCE, fields: [], members: [], ...overrides };
}

function documentedType(api: TypeApi = typeApi(), doc: unknown = undefined) {
  const written = doc ?? {
    ...EMPTY_DOC,
    reviewedApi: apiDigest(api),
    summary: 'A typed value.',
    description: 'Built by `tv*`.',
    examples: [{ path: 'test/examples/encrypt/Tv.t.sol', region: 'tv' }],
  };
  return { $schema: '../type.schema.json', id: 'types.TypedValue', api, doc: written };
}

/** A plan with one documented function, so that only the type is under test. */
function typePlan(input: {
  readonly types: readonly ApiType[];
  readonly typeFile?: unknown;
  readonly functions?: readonly ApiFunction[];
  readonly accept?: readonly string[];
}) {
  const existing = new Map<string, unknown>([[PATH, documented()]]);
  if (input.typeFile !== undefined) existing.set(TYPE_PATH, input.typeFile);
  return plan({
    functions: input.functions ?? [apiFunction()],
    types: input.types,
    existing,
    examples: { ...EXAMPLES, 'test/examples/encrypt/Tv.t.sol': TYPE_EXAMPLE },
    accept: input.accept ?? [],
  });
}

test('the group of a library is its name without the Lib prefix: its functions are attached to a type', () => {
  assert.equal(groupIdOf('LibEncryptedInput'), 'encryptedInput');
});

test('a tagged type with no file gets a scaffold: opaque fields are left out, every text empty', () => {
  const result = typePlan({ types: [apiType()] });

  const created = result.files.find((file) => file.path === TYPE_PATH);
  assert.equal(created?.change, 'create');
  assert.deepEqual(created?.content, {
    $schema: '../type.schema.json',
    id: 'types.TypedValue',
    api: typeApi(),
    doc: EMPTY_DOC,
  });
  assert.deepEqual(messages(result), [
    `${TYPE_PATH}: doc.summary is empty`,
    `${TYPE_PATH}: doc.description is empty`,
    `${TYPE_PATH}: doc.examples is empty: every page shows at least one compiled example`,
    `${TYPE_PATH}: the doc was never reviewed against this api: update it, then run 'fhevm-npm sync forge-std-doc --accept types.TypedValue'`,
  ]);
});

test('a documented type that matches its source passes, and its file is left alone', () => {
  const result = typePlan({ types: [apiType()], typeFile: documentedType() });

  assert.deepEqual(messages(result), []);
  assert.equal(result.files.find((file) => file.path === TYPE_PATH)?.change, 'none');
});

test('an untagged type of a public source is a violation, whether a tagged function uses it or not', () => {
  const user = apiFunction({ usesTypes: ['TypedValue'] });

  assert.deepEqual(messages(typePlan({ types: [untaggedType()], functions: [user] })), [
    `${TYPE_SOURCE}:4 struct TypedValue is used by encrypt.encryptBool, but has no '/// @custom:api types.TypedValue' tag: ` +
      'tag it and document it in the reference',
  ]);
  assert.deepEqual(messages(typePlan({ types: [untaggedType()] })), [
    `${TYPE_SOURCE}:4 struct TypedValue is declared in a public source, but has no '/// @custom:api types.TypedValue' tag: ` +
      'tag it and document it in the reference',
  ]);
});

test('a function that uses a type no API source declares is a violation', () => {
  const result = typePlan({ types: [], functions: [apiFunction({ usesTypes: ['Missing'] })] });

  assert.deepEqual(messages(result), [
    `${SOURCE}:23 StdFhevmEncrypt.encryptBool uses Missing, which no public source declares: ` +
      'declare it outside the `_` folders of pkg/src, or name it in FORGE_STD_EXTERNAL_TYPES',
  ]);
});

test('a function may use an external type: a type of another package, with no source and no reference file', () => {
  const user = apiFunction({ usesTypes: ['CoprocessorConfig'] });
  const external = { CoprocessorConfig: '@fhevm/solidity/lib/Impl.sol' };

  const result = plan({ functions: [user], existing: withFile(documented()), externalTypes: external });

  assert.deepEqual(messages(result), []);
  assert.equal(
    result.files.some((file) => file.path.startsWith('types/')),
    false,
  );
});

test('a type tag must name its reference id; a type file with no tagged type behind it is a violation', () => {
  assert.deepEqual(messages(typePlan({ types: [apiType({ apiTag: 'types.Other' })] })), [
    `${TYPE_SOURCE}:4 struct TypedValue is tagged 'types.Other', but its reference id is 'types.TypedValue': fix the tag`,
  ]);
  assert.deepEqual(messages(typePlan({ types: [], typeFile: documentedType() })), [
    `${TYPE_PATH}: no tagged API type of forge-fhevm-std has this id: tag the type, or delete the file (a breaking change)`,
  ]);
});

test('the kind, the source, the public fields and the enum values must match; each needs a description', () => {
  const struct = typePlan({
    types: [apiType({ source: 'pkg/src/Other.sol', fields: [{ name: 'v', type: 'uint256' }] })],
    typeFile: documentedType(typeApi({ fields: [{ name: 'v', type: 'uint8', description: '' }] })),
  });
  assert.deepEqual(messages(struct), [
    `${TYPE_PATH}: api.source is 'pkg/src/Other.sol' in the source, '${TYPE_SOURCE}' in the reference`,
    `${TYPE_PATH}: field 1 is 'uint256 v' in the source, 'uint8 v' in the reference`,
    `${TYPE_PATH}: field 'v' has no description`,
  ]);

  const colors = typeApi({ kind: 'enum', name: 'TypedValue', members: [{ name: 'Red', description: 'Red.' }] });
  const enumPlan = typePlan({
    types: [apiType({ kind: 'enum', fields: [], members: ['Red', 'Blue'] })],
    typeFile: documentedType(colors),
  });
  assert.deepEqual(messages(enumPlan), [
    `${TYPE_PATH}: api.members is 'Red, Blue' in the source, 'Red' in the reference`,
  ]);
});

test('a type example must use the type, and a function may name a type in related', () => {
  const typeFile = documentedType(typeApi(), {
    ...EMPTY_DOC,
    reviewedApi: apiDigest(typeApi()),
    summary: 'A typed value.',
    description: 'Built by `tv*`.',
    examples: [GOOD_EXAMPLE],
  });
  const fn = documented(referenceApi(), { ...writtenDoc(referenceApi()), related: ['types.TypedValue'] });
  const existing = new Map<string, unknown>([
    [PATH, fn],
    [TYPE_PATH, typeFile],
  ]);

  assert.deepEqual(messages(plan({ types: [apiType()], existing })), [
    `${TYPE_PATH}: example 'test/examples/encrypt/Good.t.sol' region 'example' never uses TypedValue`,
  ]);
});

////////////////////////////////////////////////////////////////////////////////
// Round 1 of the review
////////////////////////////////////////////////////////////////////////////////

test('a file whose id or $schema does not match its path is a violation', () => {
  const file = { ...documented(), id: 'encrypt.other', $schema: '../type.schema.json' };

  assert.deepEqual(messages(plan({ existing: withFile(file) })), [
    `${PATH}: id is 'encrypt.other', but the path of the file makes it 'encrypt.encryptBool': fix the id`,
    `${PATH}: $schema is '../type.schema.json', but a file of this kind names '../function.schema.json': fix it`,
  ]);
});

test('an overload declared twice in the reference is a violation', () => {
  const result = plan({ existing: withFile(documented(referenceApi([overload(), overload()]))) });

  assert.ok(messages(result).includes(`${PATH}: api.overloads declares encryptBool(bool) twice: keep one`));
});

test('an example that names the function only in a comment, or inside a longer name, does not call it', () => {
  const api = referenceApi();
  const doc = {
    ...writtenDoc(api),
    examples: [
      { path: 'test/examples/encrypt/Comment.t.sol', region: 'example' },
      { path: 'test/examples/encrypt/Longer.t.sol', region: 'example' },
    ],
  };

  const result = plan({
    existing: withFile(documented(api, doc)),
    examples: {
      'test/examples/encrypt/Comment.t.sol':
        '// [!region example]\n// see encryptBool(true)\n// [!endregion example]\n',
      'test/examples/encrypt/Longer.t.sol': '// [!region example]\n_encryptBool(1);\n// [!endregion example]\n',
    },
  });

  assert.deepEqual(messages(result), [
    `${PATH}: example 'test/examples/encrypt/Comment.t.sol' region 'example' never calls encryptBool(`,
    `${PATH}: example 'test/examples/encrypt/Longer.t.sol' region 'example' never calls encryptBool(`,
  ]);
});

test('--accept is refused while the doc has a broken example or link', () => {
  const api = referenceApi();
  const doc = { ...writtenDoc(api), reviewedApi: undefined, related: ['encrypt.encryptNothing'] };
  const result = plan({ existing: withFile(documented(api, doc)), accept: ['encrypt.encryptBool'] });

  assert.ok(
    messages(result).includes(
      '--accept encrypt.encryptBool: its doc has a broken example or link: fix it first, then accept it',
    ),
    messages(result).join('\n'),
  );
  assert.notEqual(result.files[0]?.change, 'update');
});

test('a type example must name the type as a whole word', () => {
  const typeFile = documentedType(typeApi(), {
    ...EMPTY_DOC,
    reviewedApi: apiDigest(typeApi()),
    summary: 'A typed value.',
    description: 'Built by `tv*`.',
    examples: [{ path: 'test/examples/encrypt/Tv.t.sol', region: 'tv' }],
  });
  const existing = new Map<string, unknown>([
    [PATH, documented()],
    [TYPE_PATH, typeFile],
  ]);

  const result = plan({
    types: [apiType()],
    existing,
    examples: {
      ...EXAMPLES,
      'test/examples/encrypt/Tv.t.sol': '// [!region tv]\nTypedValueList memory v;\n// [!endregion tv]\n',
    },
  });

  assert.deepEqual(messages(result), [
    `${TYPE_PATH}: example 'test/examples/encrypt/Tv.t.sol' region 'tv' never uses TypedValue`,
  ]);
});

test('the digest of a fixed api is a known value, which the docs-site checks too', () => {
  // The same vector and value are in docs-site/scripts/generate-reference.mjs: change both together.
  // Keys out of order, a nested empty list and a non-ASCII string: a copy that stops sorting keys, or encodes
  // text another way, gives another value.
  const vector = {
    overloads: [{ returns: [], parameters: [{ type: 'uint8', description: 'ignored', name: 'x' }] }],
    name: 'fé',
  };
  assert.equal(apiDigest(vector), DIGEST_VECTOR_VALUE);
});

test('sync validates a type file against the real type schema', async () => {
  const typeFile = `foundry/forge-fhevm-std/reference/${TYPE_PATH}`;
  const bad = { ...documentedType(), api: { ...typeApi(), kind: 'class' } };
  await inWorkspace({ [typeFile]: JSON.stringify(bad) }, async (root) => {
    copyFileSync(REAL_TYPE_SCHEMA, join(root, 'foundry/forge-fhevm-std/reference/type.schema.json'));
    const readTypes = () => ({ ...readApi(), types: [apiType()] });
    const result = await syncForgeStdDoc({ workspaceRoot: root, check: true, accept: [], readApi: readTypes });

    assert.ok(
      result.violations.some((v) => v.startsWith(`${typeFile}: /api/kind `)),
      result.violations.join('\n'),
    );
  });
});

test('--accept is refused while the file has a wrong id or $schema', () => {
  const api = referenceApi();
  const file = { ...documented(api, { ...writtenDoc(api), reviewedApi: undefined }), id: 'encrypt.other' };
  const result = plan({ existing: withFile(file), accept: ['encrypt.encryptBool'] });

  assert.ok(
    messages(result).includes(
      '--accept encrypt.encryptBool: its file names the wrong id or $schema: fix it first, then accept it',
    ),
    messages(result).join('\n'),
  );
  assert.notEqual(result.files[0]?.change, 'update');
});

test('sync --accept writes nothing for a file that does not match its schema', async () => {
  const api = referenceApi();
  const doc = { ...writtenDoc(api), reviewedApi: undefined, callouts: [{ kind: 'info', markdown: 'x' }] };
  const text = JSON.stringify(documented(api, doc));
  await inWorkspace(
    { [FILE]: text, 'foundry/forge-fhevm-std/test/examples/encrypt/Good.t.sol': EXAMPLE },
    async (root) => {
      const result = await syncForgeStdDoc({
        workspaceRoot: root,
        check: false,
        accept: ['encrypt.encryptBool'],
        readApi,
      });

      assert.equal(readFileSync(join(root, FILE), 'utf8'), text, 'the file is left as it was');
      assert.ok(
        result.violations.includes(
          '--accept encrypt.encryptBool: its file does not match its schema: fix it first, then accept it',
        ),
        result.violations.join('\n'),
      );
    },
  );
});

////////////////////////////////////////////////////////////////////////////////
// The titles of the groups: groups.json
////////////////////////////////////////////////////////////////////////////////

const titleMessages = (result: ReturnType<typeof plan>) => messages(result).filter((m) => m.includes('groups.json'));

test('every group of the reference has a title in groups.json', () => {
  const documentedFile = withFile(documented());
  assert.deepEqual(titleMessages(plan({ existing: documentedFile, groupTitles: { encrypt: 'Encryption' } })), []);
});

test('a missing groups.json, a group with no title, an empty title, or a title of no group is a violation', () => {
  const documentedFile = withFile(documented());
  assert.deepEqual(titleMessages(plan({ existing: documentedFile, groupTitles: 'missing' })), [
    'groups.json: the file is missing: give each group of the reference a title, as { "encrypt": "Encryption" }',
  ]);
  assert.deepEqual(titleMessages(plan({ existing: documentedFile, groupTitles: { decrypt: 'User decryption' } })), [
    "groups.json: the group 'encrypt' has no title",
    "groups.json: 'decrypt' is the title of no group of the reference",
  ]);
  assert.deepEqual(titleMessages(plan({ existing: documentedFile, groupTitles: { encrypt: ' ' } })), [
    "groups.json: the group 'encrypt' has no title",
  ]);
});

////////////////////////////////////////////////////////////////////////////////
// Links from the reference to the pages of the doc: docs:<page>
////////////////////////////////////////////////////////////////////////////////

const PAGE = 'concepts/sdk-functions-and-cheatcodes.md';
const withCallout = (markdown: string) =>
  withFile(documented(referenceApi(), { ...writtenDoc(referenceApi()), callouts: [{ kind: 'warning', markdown }] }));
const docLinkMessages = (result: ReturnType<typeof plan>) => messages(result).filter((m) => m.includes('docs:'));

test('a docs: link of the reference names a page that SUMMARY.md lists', () => {
  const existing = withCallout(`See [SDK functions and cheatcodes](docs:${PAGE}#why).`);
  assert.deepEqual(docLinkMessages(plan({ existing, docPages: [PAGE] })), []);
});

test('a docs: link to a page that SUMMARY.md does not list is a violation', () => {
  const existing = withCallout('See [a page](docs:concepts/gone.md).');
  assert.deepEqual(docLinkMessages(plan({ existing, docPages: [PAGE] })), [
    `${PATH}: links to docs:concepts/gone.md, which docs/SUMMARY.md does not list`,
  ]);
});

////////////////////////////////////////////////////////////////////////////////
// Every element of a public source: errors, constants, and NatSpec besides the tag
////////////////////////////////////////////////////////////////////////////////

const LIB_SOURCE = 'pkg/src/LibPlaintexts.sol';

function apiError(overrides: Partial<ApiError> = {}): ApiError {
  return {
    name: 'IndexOutOfBounds',
    container: 'LibPlaintexts',
    source: LIB_SOURCE,
    line: 30,
    apiTag: 'plaintexts.IndexOutOfBounds',
    parameters: [
      { name: 'index', type: 'uint256' },
      { name: 'length', type: 'uint256' },
    ],
    ...overrides,
  };
}

function apiConstant(overrides: Partial<ApiConstant> = {}): ApiConstant {
  return {
    name: 'FHEVM_TESTNET_GROUP',
    container: 'StdFhevmChains',
    source: 'pkg/src/StdFhevmChains.sol',
    line: 27,
    apiTag: 'chains.FHEVM_TESTNET_GROUP',
    type: 'string',
    value: '"testnet"',
    ...overrides,
  };
}

const withDoc = (existing: Map<string, unknown>) => {
  existing.set(PATH, documented());
  return existing;
};

test('the group of an interface drops its I: IFhevm is fhevm', () => {
  assert.equal(groupIdOf('IFhevm'), 'fhevm');
  assert.equal(groupIdOf('ZamaConfig'), 'zamaConfig');
});

test('a leading acronym is one word, all in lower case: IACL is acl, IFHEVMExecutor is fhevmExecutor', () => {
  assert.equal(groupIdOf('IACL'), 'acl');
  assert.equal(groupIdOf('IFHEVMExecutor'), 'fhevmExecutor');
  assert.equal(groupIdOf('IHCULimit'), 'hcuLimit');
  assert.equal(groupIdOf('IInputVerifier'), 'inputVerifier');
});

test('an untagged error or constant of a public source is a violation, and gets no reference file', () => {
  const result = plan({
    existing: withDoc(new Map()),
    errors: [apiError({ apiTag: undefined })],
    constants: [apiConstant({ apiTag: undefined })],
  });

  assert.deepEqual(messages(result), [
    `${LIB_SOURCE}:30 error IndexOutOfBounds is in a public source and has no '/// @custom:api plaintexts.IndexOutOfBounds' tag: ` +
      'tag it and document it in the reference',
    "pkg/src/StdFhevmChains.sol:27 constant FHEVM_TESTNET_GROUP is in a public source and has no '/// @custom:api " +
      "chains.FHEVM_TESTNET_GROUP' tag: tag it and document it in the reference",
  ]);
  assert.equal(
    result.files.some((file) => file.path !== PATH),
    false,
  );
});

test('a tagged error or constant gets a scaffold of its kind, in the group of its contract', () => {
  const result = plan({ existing: withDoc(new Map()), errors: [apiError()], constants: [apiConstant()] });

  const error = result.files.find((file) => file.path === 'plaintexts/IndexOutOfBounds.json');
  assert.deepEqual(error?.content, {
    $schema: '../error.schema.json',
    id: 'plaintexts.IndexOutOfBounds',
    api: {
      kind: 'error',
      contract: 'LibPlaintexts',
      source: LIB_SOURCE,
      name: 'IndexOutOfBounds',
      parameters: [
        { name: 'index', type: 'uint256', description: '' },
        { name: 'length', type: 'uint256', description: '' },
      ],
    },
    doc: EMPTY_DOC,
  });
  const constant = result.files.find((file) => file.path === 'chains/FHEVM_TESTNET_GROUP.json');
  assert.deepEqual(constant?.content.api, {
    kind: 'constant',
    contract: 'StdFhevmChains',
    source: 'pkg/src/StdFhevmChains.sol',
    name: 'FHEVM_TESTNET_GROUP',
    type: 'string',
    value: '"testnet"',
  });
  assert.ok(messages(result).includes("plaintexts/IndexOutOfBounds.json: parameter 'index' has no description"));
});

test('an error whose source changed fails against its reference file', () => {
  const existing = withDoc(new Map());
  existing.set('plaintexts/IndexOutOfBounds.json', {
    $schema: '../error.schema.json',
    id: 'plaintexts.IndexOutOfBounds',
    api: {
      kind: 'error',
      contract: 'LibPlaintexts',
      source: LIB_SOURCE,
      name: 'IndexOutOfBounds',
      parameters: [{ name: 'index', type: 'uint8', description: 'The index.' }],
    },
    doc: EMPTY_DOC,
  });

  assert.ok(
    messages(plan({ existing, errors: [apiError()] })).includes(
      'plaintexts/IndexOutOfBounds.json: 2 parameter(s) in the source, 1 in the reference',
    ),
  );
});

const versionConstant = (value: string) =>
  apiConstant({
    name: 'VERSION',
    container: 'StdFhevmVersion',
    source: 'pkg/src/StdFhevmVersion.sol',
    line: 8,
    apiTag: 'version.VERSION',
    value,
  });

const versionReference = (api: Record<string, unknown>) => ({
  $schema: '../constant.schema.json',
  id: 'version.VERSION',
  api: {
    kind: 'constant',
    contract: 'StdFhevmVersion',
    source: 'pkg/src/StdFhevmVersion.sol',
    name: 'VERSION',
    type: 'string',
    ...api,
  },
  doc: EMPTY_DOC,
});

test('a release changes the value that the build writes, and the reference of that constant still matches', () => {
  const existing = withDoc(new Map());
  existing.set('version/VERSION.json', versionReference({}));

  const result = plan({
    existing,
    constants: [versionConstant('"0.15.0"')],
    buildWrittenConstants: ['version.VERSION'],
  });

  assert.deepEqual(
    messages(result).filter((message) => message.startsWith('version/VERSION.json: api.')),
    [],
  );
});

test('the reference of a constant that the build writes records no value', () => {
  const existing = withDoc(new Map());
  existing.set('version/VERSION.json', versionReference({ value: '"0.14.0"' }));

  assert.ok(
    messages(
      plan({ existing, constants: [versionConstant('"0.14.0"')], buildWrittenConstants: ['version.VERSION'] }),
    ).includes('version/VERSION.json: api.value must be absent: the build writes the value of this constant'),
  );

  const scaffold = plan({
    existing: withDoc(new Map()),
    constants: [versionConstant('"0.14.0"')],
    buildWrittenConstants: ['version.VERSION'],
  }).files.find((file) => file.path === 'version/VERSION.json');
  assert.equal('value' in (scaffold?.content.api ?? {}), false);
});

////////////////////////////////////////////////////////////////////////////////
// Flags
////////////////////////////////////////////////////////////////////////////////

const FLAGS: Readonly<Record<string, FlagDefinition>> = {
  'sdk-call': { appliesTo: ['function'], summary: 'An SDK call.', description: 'See [the page](docs:concepts/x.md).' },
  unmetered: { appliesTo: ['function'], summary: 'Not metered.', description: 'No gas.' },
  'hand-written-value': { appliesTo: ['error'], summary: 'Hand-written.', description: 'Never write fields.' },
};

const withFlags = (flags: readonly string[]) =>
  withFile(documented(referenceApi(), { ...writtenDoc(referenceApi()), flags }));
const flagMessages = (result: Parameters<typeof messages>[0]) =>
  messages(result).filter((message) => message.includes('flag') || message.includes('unmetered'));

test('a flag must be defined in flags.json, and named once', () => {
  const result = plan({ existing: withFlags(['sdk-call', 'nope', 'sdk-call']), flags: FLAGS });

  assert.deepEqual(flagMessages(result), [
    `${PATH}: flag 'nope' is not defined in flags.json: define it, or remove it`,
    `${PATH}: flag 'sdk-call' is named twice`,
  ]);
});

test('the unmetered flag follows the unmetered modifier of the source, in both directions', () => {
  const metered = apiFunction({ modifiers: ['unmetered'] });

  assert.deepEqual(flagMessages(plan({ functions: [metered], existing: withFlags([]), flags: FLAGS })), [
    `${PATH}: the source invokes \`unmetered\`, but the doc has no 'unmetered' flag: add the flag`,
  ]);
  assert.deepEqual(flagMessages(plan({ existing: withFlags(['unmetered']), flags: FLAGS })), [
    `${PATH}: the doc has the 'unmetered' flag, but the source does not invoke \`unmetered\`: remove the flag`,
  ]);
  assert.deepEqual(flagMessages(plan({ functions: [metered], existing: withFlags(['unmetered']), flags: FLAGS })), []);
});

test('the flags page has one section per flag, with its docs: links made relative to docs/reference/', () => {
  const page = renderFlagsPage(FLAGS);

  assert.match(page, /^# Flags\n/);
  assert.match(page, /## `sdk-call`\n\nAn SDK call\.\n\nSee \[the page\]\(\.\.\/concepts\/x\.md\)\./);
  assert.match(page, /## `unmetered`\n\nNot metered\.\n\nNo gas\.\n\nApplies to a function\.\n/);
});

test('a flag describes its element directly: on another kind of element, it is a violation', () => {
  assert.deepEqual(flagMessages(plan({ existing: withFlags(['hand-written-value']), flags: FLAGS })), [
    `${PATH}: flag 'hand-written-value' describes an error, not a function: remove it`,
  ]);
});

test('a Not OK example may skip the element when another example calls it; alone, it may not', () => {
  const notOk = { title: 'Not OK: the wrong call', path: 'test/examples/encrypt/Good.t.sol', region: 'other' };
  const examples = {
    'test/examples/encrypt/Good.t.sol': `${EXAMPLE}\n// [!region other]\nnothingHere();\n// [!endregion other]\n`,
  };
  const doc = (list: readonly unknown[]) => ({ ...writtenDoc(referenceApi()), examples: list });
  const ok = writtenDoc(referenceApi()).examples[0];

  const withOk = plan({ existing: withFile(documented(referenceApi(), doc([notOk, ok]))), examples });
  assert.equal(
    messages(withOk).some((message) => message.includes("region 'other' never calls")),
    false,
  );

  const alone = plan({ existing: withFile(documented(referenceApi(), doc([notOk]))), examples });
  assert.ok(messages(alone).some((message) => message.includes("region 'other' never calls")));
});

////////////////////////////////////////////////////////////////////////////////
// Deprecation
////////////////////////////////////////////////////////////////////////////////

/** The element that replaces `encrypt.encryptBool` in the deprecation tests. */
const replacement = (overrides: Partial<ApiFunction> = {}) =>
  apiFunction({
    name: 'encryptBoolean',
    signature: 'encryptBoolean(bool)',
    declaration: 'function encryptBoolean(bool value) internal returns (externalEbool handle, bytes memory proof)',
    apiTag: 'encrypt.encryptBoolean',
    ...overrides,
  });
const deprecatedSource = (replacedBy = 'encrypt.encryptBoolean') => apiFunction({ deprecatedBy: replacedBy });
const withDeprecated = (deprecated?: unknown) =>
  withFile(
    documented(referenceApi(), {
      ...writtenDoc(referenceApi()),
      ...(deprecated === undefined ? {} : { deprecated }),
    }),
  );
const DEPRECATED = { since: '0.14.1', replacedBy: 'encrypt.encryptBoolean' };
const deprecationMessages = (result: Parameters<typeof messages>[0]) =>
  messages(result).filter((message) => message.includes('deprecat') || message.includes('replaced by'));

test('a deprecated element agrees with its source: the tag and the doc go together, in both directions', () => {
  assert.deepEqual(
    deprecationMessages(plan({ functions: [deprecatedSource(), replacement()], existing: withDeprecated() })),
    [
      `${PATH}: the source marks it '@custom:deprecated encrypt.encryptBoolean', but the doc has no 'deprecated': ` +
        'add { since, replacedBy }',
    ],
  );
  assert.deepEqual(
    deprecationMessages(plan({ functions: [apiFunction(), replacement()], existing: withDeprecated(DEPRECATED) })),
    [`${PATH}: the doc has 'deprecated', but the source has no '@custom:deprecated' tag: add the tag, or remove it`],
  );
  assert.deepEqual(
    deprecationMessages(plan({ functions: [deprecatedSource(), replacement()], existing: withDeprecated(DEPRECATED) })),
    [],
  );
});

test('a deprecated element names one replacement: the same in the source and the doc', () => {
  const result = plan({
    functions: [deprecatedSource(), replacement()],
    existing: withDeprecated({ since: '0.14.1', replacedBy: 'encrypt.encryptBool' }),
  });

  assert.ok(
    deprecationMessages(result).includes(
      `${PATH}: the doc says it is replaced by 'encrypt.encryptBool', the source by 'encrypt.encryptBoolean': ` +
        'make them agree',
    ),
  );
});

test('the replacement of a deprecated element is a tagged API element that is not deprecated itself', () => {
  assert.deepEqual(
    deprecationMessages(
      plan({
        functions: [deprecatedSource('encrypt.nope'), replacement()],
        existing: withDeprecated({ since: '0.14.1', replacedBy: 'encrypt.nope' }),
      }),
    ),
    [`${PATH}: it is replaced by 'encrypt.nope', which no tagged API element has: name an element of the API`],
  );
  assert.ok(
    deprecationMessages(
      plan({
        functions: [deprecatedSource(), replacement({ deprecatedBy: 'encrypt.encryptBool' })],
        existing: withDeprecated(DEPRECATED),
      }),
    ).includes(`${PATH}: it is replaced by 'encrypt.encryptBoolean', which is deprecated too: name its replacement`),
  );
});

test('the overloads of a deprecated function are all deprecated, by the same replacement', () => {
  const overloadOf = (deprecatedBy?: string) =>
    apiFunction({
      signature: 'encryptBool(bool,address)',
      ...(deprecatedBy === undefined ? {} : { deprecatedBy }),
    });

  assert.ok(
    deprecationMessages(
      plan({ functions: [deprecatedSource(), overloadOf(), replacement()], existing: withDeprecated(DEPRECATED) }),
    ).includes(`${PATH}: its overloads do not agree on '@custom:deprecated': tag them all, with the same replacement`),
  );
});

test('a related link never sends a reader to a deprecated element: it names the replacement', () => {
  const typeFile = documentedType(typeApi(), {
    ...EMPTY_DOC,
    reviewedApi: apiDigest(typeApi()),
    summary: 'A typed value.',
    description: 'Built by `tv*`.',
    examples: [{ path: 'test/examples/encrypt/Tv.t.sol', region: 'tv' }],
    related: ['encrypt.encryptBool'],
  });
  const result = typePlan({ types: [apiType()], typeFile, functions: [deprecatedSource(), replacement()] });

  assert.ok(
    messages(result).includes(
      `${TYPE_PATH}: related names 'encrypt.encryptBool', which is deprecated: name its replacement 'encrypt.encryptBoolean'`,
    ),
  );
});

test('a type, an error and a constant follow their @custom:deprecated tag, as a function does', () => {
  const missing = (path: string) =>
    `${path}: the source marks it '@custom:deprecated encrypt.encryptBool', but the doc has no 'deprecated': ` +
    'add { since, replacedBy }';

  const typeResult = typePlan({
    types: [apiType({ deprecatedBy: 'encrypt.encryptBool' })],
    typeFile: documentedType(),
  });
  assert.ok(deprecationMessages(typeResult).includes(missing(TYPE_PATH)));

  const existing = withDoc(new Map());
  existing.set('plaintexts/IndexOutOfBounds.json', {
    $schema: '../error.schema.json',
    id: 'plaintexts.IndexOutOfBounds',
    api: { kind: 'error', contract: 'LibPlaintexts', source: LIB_SOURCE, name: 'IndexOutOfBounds', parameters: [] },
    doc: EMPTY_DOC,
  });
  existing.set('chains/FHEVM_TESTNET_GROUP.json', {
    $schema: '../constant.schema.json',
    id: 'chains.FHEVM_TESTNET_GROUP',
    api: {
      kind: 'constant',
      contract: 'StdFhevmChains',
      source: 'pkg/src/StdFhevmChains.sol',
      name: 'FHEVM_TESTNET_GROUP',
      type: 'string',
      value: '"testnet"',
    },
    doc: EMPTY_DOC,
  });
  const result = plan({
    existing,
    errors: [apiError({ deprecatedBy: 'encrypt.encryptBool' })],
    constants: [apiConstant({ deprecatedBy: 'encrypt.encryptBool' })],
  });
  assert.ok(deprecationMessages(result).includes(missing('plaintexts/IndexOutOfBounds.json')));
  assert.ok(deprecationMessages(result).includes(missing('chains/FHEVM_TESTNET_GROUP.json')));
});
