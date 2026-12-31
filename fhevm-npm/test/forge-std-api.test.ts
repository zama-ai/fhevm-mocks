import type { ApiContract, ApiFunction } from '../base/forge-std-api.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  apiOfSourceUnit,
  commentAbove,
  deprecatedTagOf,
  extraNatSpecOf,
  natSpecBlocksBesidesTags,
  natSpecOf,
} from '../base/forge-std-api.ts';
import { defined } from '../base/defined.ts';

////////////////////////////////////////////////////////////////////////////////
// A source unit as `forge build --ast` writes it, reduced to the fields the listing reads
////////////////////////////////////////////////////////////////////////////////

const SOURCE_PATH = 'pkg/src/StdFhevmThing.sol';

type FunctionSpec = {
  readonly name: string;
  readonly visibility: 'public' | 'external' | 'internal' | 'private';
  readonly stateMutability?: string;
  readonly kind?: string;
  readonly parameters?: ReadonlyArray<readonly [string, string]>;
  readonly returns?: ReadonlyArray<readonly [string, string]>;
  /** The byte offset of the function in the source. */
  readonly offset: number;
};

function _parameterList(parameters: ReadonlyArray<readonly [string, string]>): object {
  return {
    nodeType: 'ParameterList',
    parameters: parameters.map(([type, name]: readonly [string, string]) => ({
      nodeType: 'VariableDeclaration',
      name,
      typeDescriptions: { typeString: type },
    })),
  };
}

function _functionNode(spec: FunctionSpec): object {
  return {
    nodeType: 'FunctionDefinition',
    kind: spec.kind ?? 'function',
    name: spec.name,
    visibility: spec.visibility,
    stateMutability: spec.stateMutability ?? 'nonpayable',
    parameters: _parameterList(spec.parameters ?? []),
    returnParameters: _parameterList(spec.returns ?? []),
    src: `${String(spec.offset)}:10:0`,
  };
}

function _contractNode(name: string, abstract: boolean, functions: readonly FunctionSpec[]): object {
  return {
    nodeType: 'ContractDefinition',
    name,
    abstract,
    contractKind: 'contract',
    nodes: [
      {
        nodeType: 'StructDefinition',
        name: 'NotAFunction',
      },
      ...functions.map(_functionNode),
    ],
  };
}

function _sourceUnit(...contracts: object[]): object {
  return {
    nodeType: 'SourceUnit',
    absolutePath: SOURCE_PATH,
    nodes: [{ nodeType: 'PragmaDirective' }, ...contracts],
  };
}

/** Three lines: offsets 0, 10 and 20 are on lines 1, 2 and 3. */
const SOURCE_TEXT = '123456789\n123456789\n123456789\n';

////////////////////////////////////////////////////////////////////////////////

test('lists the public and internal functions of each contract, with their types, and no private one', () => {
  const ast = _sourceUnit(
    _contractNode('StdFhevmThing', true, [
      {
        name: 'encryptBool',
        visibility: 'internal',
        parameters: [
          ['bool', 'value'],
          ['address', 'contractAddress'],
        ],
        returns: [['ebool', 'handle']],
        offset: 0,
      },
      {
        name: 'version',
        visibility: 'public',
        stateMutability: 'pure',
        returns: [['string memory', '']],
        offset: 10,
      },
      {
        name: 'helper',
        visibility: 'private',
        offset: 20,
      },
      {
        name: '',
        kind: 'constructor',
        visibility: 'internal',
        offset: 20,
      },
    ]),
  );

  const api = apiOfSourceUnit({
    ast,
    sourcePath: SOURCE_PATH,
    sourceText: SOURCE_TEXT,
  });

  assert.deepEqual(api.violations, []);
  assert.deepEqual(api.contracts, [
    {
      name: 'StdFhevmThing',
      source: SOURCE_PATH,
      abstract: true,
      functions: [
        {
          name: 'encryptBool',
          signature: 'encryptBool(bool,address)',
          declaration: '123456789',
          visibility: 'internal',
          stateMutability: 'nonpayable',
          parameters: [
            {
              name: 'value',
              type: 'bool',
            },
            {
              name: 'contractAddress',
              type: 'address',
            },
          ],
          returns: [
            {
              name: 'handle',
              type: 'ebool',
            },
          ],
          line: 1,
          natspec: {},
        },
        {
          name: 'version',
          signature: 'version()',
          declaration: '123456789',
          visibility: 'public',
          stateMutability: 'pure',
          parameters: [],
          returns: [
            {
              name: '',
              type: 'string memory',
            },
          ],
          line: 2,
          natspec: {},
        },
      ],
      natspec: {},
    },
  ]);
});

test('groups the functions by contract, each with only the functions it declares', () => {
  const ast = _sourceUnit(
    _contractNode('StdFhevmA', true, [
      {
        name: 'a',
        visibility: 'internal',
        offset: 0,
      },
    ]),
    _contractNode('StdFhevmB', false, [
      {
        name: 'b',
        visibility: 'external',
        offset: 10,
      },
    ]),
  );

  const api = apiOfSourceUnit({
    ast,
    sourcePath: SOURCE_PATH,
    sourceText: SOURCE_TEXT,
  });

  assert.deepEqual(
    api.contracts.map(({ name, abstract, functions }: ApiContract) => [
      name,
      abstract,
      functions.map((one: ApiFunction) => one.name),
    ]),
    [
      ['StdFhevmA', true, ['a']],
      ['StdFhevmB', false, ['b']],
    ],
  );
});

test('a public, external or internal function named with a "_" prefix is a violation: "_" is for private ones', () => {
  const ast = _sourceUnit(
    _contractNode('StdFhevmThing', true, [
      {
        name: '_internalHelper',
        visibility: 'internal',
        offset: 0,
      },
      {
        name: '_publicHelper',
        visibility: 'public',
        offset: 10,
      },
      {
        name: '_externalHelper',
        visibility: 'external',
        offset: 10,
      },
      {
        name: '_privateHelper',
        visibility: 'private',
        offset: 20,
      },
      {
        name: 'fine',
        visibility: 'internal',
        offset: 20,
      },
    ]),
  );

  const api = apiOfSourceUnit({
    ast,
    sourcePath: SOURCE_PATH,
    sourceText: SOURCE_TEXT,
  });

  assert.deepEqual(api.violations, [
    `${SOURCE_PATH}:1 StdFhevmThing._internalHelper is internal and starts with "_": the prefix is for private functions only`,
    `${SOURCE_PATH}:2 StdFhevmThing._publicHelper is public and starts with "_": the prefix is for private functions only`,
    `${SOURCE_PATH}:2 StdFhevmThing._externalHelper is external and starts with "_": the prefix is for private functions only`,
  ]);
});

test('NatSpec: untagged text is the notice, and @notice, @dev, @param and @return are read, over several lines', () => {
  assert.deepEqual(
    natSpecOf(
      ' Encrypts a bool for a contract.\n @dev Reads the current stack,\n      then the input verifier.\n' +
        ' @param value The cleartext.\n @param contractAddress The contract that receives it.\n' +
        ' @return handle The external handle.\n @return proof The input proof.\n @custom:security none',
    ),
    {
      notice: 'Encrypts a bool for a contract.',
      dev: 'Reads the current stack, then the input verifier.',
      params: {
        value: 'The cleartext.',
        contractAddress: 'The contract that receives it.',
      },
      returns: ['handle The external handle.', 'proof The input proof.'],
    },
  );
  assert.deepEqual(natSpecOf(undefined), {}, 'no documentation');
});

test('a function and a contract carry their NatSpec when the source has some', () => {
  const ast = _sourceUnit({
    ..._contractNode('StdFhevmThing', true, [
      {
        name: 'f',
        visibility: 'internal',
        offset: 0,
      },
    ]),
    documentation: {
      nodeType: 'StructuredDocumentation',
      text: ' @notice Encrypt inputs.',
    },
  });
  const withDoc = ast as { nodes: Array<{ nodes?: object[] }> };
  const contract = withDoc.nodes[1] as { nodes: Array<Record<string, unknown>> };
  defined(contract.nodes[1]).documentation = {
    nodeType: 'StructuredDocumentation',
    text: ' @notice Does f.',
  };

  const api = apiOfSourceUnit({
    ast,
    sourcePath: SOURCE_PATH,
    sourceText: SOURCE_TEXT,
  });

  assert.deepEqual(api.contracts[0]?.natspec, { notice: 'Encrypt inputs.' });
  assert.deepEqual(api.contracts[0].functions[0]?.natspec, { notice: 'Does f.' });
});

test('the declaration is the source text of the header, without modifiers, on one line', () => {
  const source = [
    'contract C {',
    '    function f(uint256 a, bytes memory b)',
    '        internal',
    '        unmetered',
    '        returns (bytes memory out)',
    '    {',
    '        out = b;',
    '    }',
    '}',
    '',
  ].join('\n');
  const start = source.indexOf('function f');
  const bodyStart = source.indexOf('{\n        out');
  const end = source.indexOf('    }\n}') + 5;
  const ast = _sourceUnit({
    nodeType: 'ContractDefinition',
    name: 'C',
    abstract: true,
    nodes: [
      {
        ..._functionNode({
          name: 'f',
          visibility: 'internal',
          offset: start,
        }),
        src: `${String(start)}:${String(end - start)}:0`,
        body: {
          nodeType: 'Block',
          src: `${String(bodyStart)}:${String(end - bodyStart)}:0`,
        },
        modifiers: [
          {
            nodeType: 'ModifierInvocation',
            src: `${String(source.indexOf('unmetered'))}:9:0`,
          },
        ],
      },
    ],
  });

  const api = apiOfSourceUnit({
    ast,
    sourcePath: SOURCE_PATH,
    sourceText: source,
  });

  assert.equal(
    api.contracts[0]?.functions[0]?.declaration,
    'function f(uint256 a, bytes memory b) internal returns (bytes memory out)',
  );
});

test('NatSpec @param splits the name from the text on any run of white space', () => {
  assert.deepEqual(natSpecOf(' @param value  Two  spaces.\n @param other\tA tab.'), {
    params: {
      value: 'Two  spaces.',
      other: 'A tab.',
    },
  });
});

test('a parameter type is its source text, with its data location, when the AST gives its range', () => {
  const source = 'function f(TypedValue memory a, uint256) internal returns (bytes memory out) {}';
  const declaration = (text: string, name: string, typeString: string): Record<string, unknown> => ({
    nodeType: 'VariableDeclaration',
    name,
    typeDescriptions: { typeString },
    src: `${String(source.indexOf(text))}:${String(text.length)}:0`,
  });
  const node = {
    ..._functionNode({
      name: 'f',
      visibility: 'internal',
      offset: 0,
    }),
    src: `0:${String(source.length)}:0`,
    parameters: {
      nodeType: 'ParameterList',
      parameters: [declaration('TypedValue memory a', 'a', 'struct TypedValue'), declaration('uint256', '', 'uint256')],
    },
    returnParameters: {
      nodeType: 'ParameterList',
      parameters: [declaration('bytes memory out', 'out', 'bytes')],
    },
  };
  const ast = _sourceUnit({
    nodeType: 'ContractDefinition',
    name: 'C',
    abstract: true,
    nodes: [node],
  });

  const fn = apiOfSourceUnit({
    ast,
    sourcePath: SOURCE_PATH,
    sourceText: source,
  }).contracts[0]?.functions[0];

  assert.deepEqual(fn?.parameters, [
    {
      name: 'a',
      type: 'TypedValue memory',
    },
    {
      name: '',
      type: 'uint256',
    },
  ]);
  assert.deepEqual(fn.returns, [
    {
      name: 'out',
      type: 'bytes memory',
    },
  ]);
});

test('the API tag of a function is its `@custom:api <id>`, absent when the function has none', () => {
  const ast = _sourceUnit(
    _contractNode('StdFhevmThing', true, [
      {
        name: 'f',
        visibility: 'internal',
        offset: 0,
      },
      {
        name: 'g',
        visibility: 'internal',
        offset: 10,
      },
    ]),
  );
  const contract = defined((ast as { nodes: Array<{ nodes: Array<Record<string, unknown>> }> }).nodes[1]);
  defined(contract.nodes[1]).documentation = {
    nodeType: 'StructuredDocumentation',
    text: ' @custom:api thing.f\n @param x The x.',
  };

  const functions = apiOfSourceUnit({
    ast,
    sourcePath: SOURCE_PATH,
    sourceText: SOURCE_TEXT,
  }).contracts[0]?.functions;

  assert.equal(functions?.[0]?.apiTag, 'thing.f');
  assert.equal(functions[1]?.apiTag, undefined);
  assert.equal(Object.hasOwn(functions[1] ?? {}, 'apiTag'), false, 'no key at all, so listings stay as they were');
});

test('lists the structs and enums of a source, top-level or in a contract, with their tag and fields', () => {
  const struct = {
    nodeType: 'StructDefinition',
    name: 'TypedValue',
    src: '0:10:0',
    documentation: {
      nodeType: 'StructuredDocumentation',
      text: ' @custom:api types.TypedValue',
    },
    members: [
      {
        nodeType: 'VariableDeclaration',
        name: '_t',
        typeDescriptions: { typeString: 'uint8' },
      },
      {
        nodeType: 'VariableDeclaration',
        name: 'v',
        typeDescriptions: { typeString: 'uint256' },
      },
    ],
  };
  const enumNode = {
    nodeType: 'EnumDefinition',
    name: 'Color',
    src: '10:10:0',
    members: [
      {
        nodeType: 'EnumValue',
        name: 'Red',
      },
    ],
  };
  const contract = _contractNode('StdFhevmThing', true, []) as { nodes: object[] };
  contract.nodes.push(enumNode);
  const ast = _sourceUnit(struct, contract);

  assert.deepEqual(
    apiOfSourceUnit({
      ast,
      sourcePath: SOURCE_PATH,
      sourceText: SOURCE_TEXT,
    }).types,
    [
      {
        kind: 'struct',
        name: 'TypedValue',
        source: SOURCE_PATH,
        line: 1,
        apiTag: 'types.TypedValue',
        fields: [
          {
            name: '_t',
            type: 'uint8',
          },
          {
            name: 'v',
            type: 'uint256',
          },
        ],
        members: [],
      },
      // The helper's contract declares a struct before its functions.
      {
        kind: 'struct',
        name: 'NotAFunction',
        source: SOURCE_PATH,
        line: 1,
        fields: [],
        members: [],
      },
      {
        kind: 'enum',
        name: 'Color',
        source: SOURCE_PATH,
        line: 2,
        fields: [],
        members: ['Red'],
      },
    ],
  );
});

test('a function names the structs and enums its parameters and return values use', () => {
  const ast = _sourceUnit(
    _contractNode('StdFhevmThing', true, [
      {
        name: 'f',
        visibility: 'internal',
        parameters: [
          ['struct TypedValue memory[]', 'values'],
          ['enum LibX.Color', 'c'],
          ['address', 'a'],
        ],
        returns: [['struct EncryptedInput memory', '']],
        offset: 0,
      },
      {
        name: 'g',
        visibility: 'internal',
        parameters: [['uint8', 'x']],
        offset: 10,
      },
    ]),
  );

  const functions = apiOfSourceUnit({
    ast,
    sourcePath: SOURCE_PATH,
    sourceText: SOURCE_TEXT,
  }).contracts[0]?.functions;

  assert.deepEqual(functions?.[0]?.usesTypes, ['Color', 'EncryptedInput', 'TypedValue']);
  assert.equal(Object.hasOwn(functions[1] ?? {}, 'usesTypes'), false, 'no key when it uses none');
});

test('extra NatSpec: anything besides the @custom:api line counts, the tag alone does not', () => {
  assert.deepEqual(extraNatSpecOf(' @custom:api plaintexts.boolAt'), {});
  assert.deepEqual(extraNatSpecOf(undefined), {});
  assert.deepEqual(extraNatSpecOf(' @notice Returns the value.\n @custom:api plaintexts.boolAt'), {
    extraNatSpec: true,
  });
  assert.deepEqual(extraNatSpecOf(' Returned if the index is past the end.\n @custom:api x.Y'), { extraNatSpec: true });
});

test('a top-level constant takes its tag from the /// lines just above it: solc keeps none in the AST', () => {
  const text = [
    'import {X} from "./X.sol";',
    '/// @custom:api chains.FHEVM_MAINNET_GROUP',
    '// A maintainer note, between the tag and the constant.',
    '// forge-lint: disable-next-line(screaming-snake-case-const)',
    'string constant FHEVM_MAINNET_GROUP = "mainnet";',
    'string constant FHEVM_TESTNET_GROUP = "testnet";',
  ].join('\n');

  assert.equal(commentAbove(text, 5), '@custom:api chains.FHEVM_MAINNET_GROUP');
  assert.equal(commentAbove(text, 6), undefined);
});

test('a public file keeps no NatSpec but tags: each block with more is found, by the line it starts on', () => {
  const source = [
    '/// @custom:api plaintexts.boolAt',
    'function boolAt() {}',
    '/// @notice Returns a value.',
    '/// @custom:api plaintexts.uint8At',
    'function uint8At() {}',
    '// A plain comment is a maintainer note.',
    '/**',
    ' * @title A library',
    ' */',
    'library L {}',
    '/** @custom:api types.T */',
    'struct T { uint256 a; }',
  ].join('\n');

  assert.deepEqual(natSpecBlocksBesidesTags(source), [3, 7]);
});

test('a @custom:deprecated line with more than one id is extra NatSpec, never a silent tag', () => {
  const malformed = ' @custom:api a.b\n @custom:deprecated use a.c instead';
  assert.deepEqual(deprecatedTagOf(malformed), {});
  assert.deepEqual(extraNatSpecOf(malformed), { extraNatSpec: true });
  assert.deepEqual(extraNatSpecOf(' @custom:api a.b\n @custom:deprecated'), { extraNatSpec: true });
  assert.deepEqual(
    natSpecBlocksBesidesTags('/// @custom:api a.b\n/// @custom:deprecated use a.c instead\nfunction b() {}'),
    [1],
  );
});

test('a @custom:deprecated line names the replacement, and is a tag, not extra NatSpec', () => {
  assert.deepEqual(deprecatedTagOf(' @custom:api a.b\n @custom:deprecated a.c'), { deprecatedBy: 'a.c' });
  assert.deepEqual(deprecatedTagOf(' @custom:api a.b'), {});
  assert.deepEqual(extraNatSpecOf(' @custom:api a.b\n @custom:deprecated a.c'), {});
  assert.deepEqual(natSpecBlocksBesidesTags('/// @custom:api a.b\n/// @custom:deprecated a.c\nfunction b() {}'), []);
});
