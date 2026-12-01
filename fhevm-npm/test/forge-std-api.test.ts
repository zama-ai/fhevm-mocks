import assert from 'node:assert/strict';
import test from 'node:test';

import { apiOfSourceUnit } from '../base/forge-std-api.ts';

////////////////////////////////////////////////////////////////////////////////
// A source unit as `forge build --ast` writes it, reduced to the fields the listing reads
////////////////////////////////////////////////////////////////////////////////

const SOURCE_PATH = 'pkg/src/StdFhevmThing.sol';

type FunctionSpec = {
  readonly name: string;
  readonly visibility: 'public' | 'external' | 'internal' | 'private';
  readonly stateMutability?: string;
  readonly kind?: string;
  readonly parameters?: readonly (readonly [string, string])[];
  readonly returns?: readonly (readonly [string, string])[];
  /** The byte offset of the function in the source. */
  readonly offset: number;
};

function parameterList(parameters: readonly (readonly [string, string])[]): object {
  return {
    nodeType: 'ParameterList',
    parameters: parameters.map(([type, name]) => ({
      nodeType: 'VariableDeclaration',
      name,
      typeDescriptions: { typeString: type },
    })),
  };
}

function functionNode(spec: FunctionSpec): object {
  return {
    nodeType: 'FunctionDefinition',
    kind: spec.kind ?? 'function',
    name: spec.name,
    visibility: spec.visibility,
    stateMutability: spec.stateMutability ?? 'nonpayable',
    parameters: parameterList(spec.parameters ?? []),
    returnParameters: parameterList(spec.returns ?? []),
    src: `${String(spec.offset)}:10:0`,
  };
}

function contractNode(name: string, abstract: boolean, functions: readonly FunctionSpec[]): object {
  return {
    nodeType: 'ContractDefinition',
    name,
    abstract,
    contractKind: 'contract',
    nodes: [{ nodeType: 'StructDefinition', name: 'NotAFunction' }, ...functions.map(functionNode)],
  };
}

function sourceUnit(...contracts: object[]): object {
  return { nodeType: 'SourceUnit', absolutePath: SOURCE_PATH, nodes: [{ nodeType: 'PragmaDirective' }, ...contracts] };
}

/** Three lines: offsets 0, 10 and 20 are on lines 1, 2 and 3. */
const SOURCE_TEXT = '123456789\n123456789\n123456789\n';

////////////////////////////////////////////////////////////////////////////////

test('lists the public and internal functions of each contract, with their types, and no private one', () => {
  const ast = sourceUnit(
    contractNode('StdFhevmThing', true, [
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
      { name: 'version', visibility: 'public', stateMutability: 'pure', returns: [['string memory', '']], offset: 10 },
      { name: 'helper', visibility: 'private', offset: 20 },
      { name: '', kind: 'constructor', visibility: 'internal', offset: 20 },
    ]),
  );

  const api = apiOfSourceUnit({ ast, sourcePath: SOURCE_PATH, sourceText: SOURCE_TEXT });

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
          visibility: 'internal',
          stateMutability: 'nonpayable',
          parameters: [
            { name: 'value', type: 'bool' },
            { name: 'contractAddress', type: 'address' },
          ],
          returns: [{ name: 'handle', type: 'ebool' }],
          line: 1,
        },
        {
          name: 'version',
          signature: 'version()',
          visibility: 'public',
          stateMutability: 'pure',
          parameters: [],
          returns: [{ name: '', type: 'string memory' }],
          line: 2,
        },
      ],
    },
  ]);
});

test('groups the functions by contract, each with only the functions it declares', () => {
  const ast = sourceUnit(
    contractNode('StdFhevmA', true, [{ name: 'a', visibility: 'internal', offset: 0 }]),
    contractNode('StdFhevmB', false, [{ name: 'b', visibility: 'external', offset: 10 }]),
  );

  const api = apiOfSourceUnit({ ast, sourcePath: SOURCE_PATH, sourceText: SOURCE_TEXT });

  assert.deepEqual(
    api.contracts.map(({ name, abstract, functions }) => [name, abstract, functions.map((one) => one.name)]),
    [
      ['StdFhevmA', true, ['a']],
      ['StdFhevmB', false, ['b']],
    ],
  );
});

test('a public, external or internal function named with a "_" prefix is a violation: "_" is for private ones', () => {
  const ast = sourceUnit(
    contractNode('StdFhevmThing', true, [
      { name: '_internalHelper', visibility: 'internal', offset: 0 },
      { name: '_publicHelper', visibility: 'public', offset: 10 },
      { name: '_externalHelper', visibility: 'external', offset: 10 },
      { name: '_privateHelper', visibility: 'private', offset: 20 },
      { name: 'fine', visibility: 'internal', offset: 20 },
    ]),
  );

  const api = apiOfSourceUnit({ ast, sourcePath: SOURCE_PATH, sourceText: SOURCE_TEXT });

  assert.deepEqual(api.violations, [
    `${SOURCE_PATH}:1 StdFhevmThing._internalHelper is internal and starts with "_": the prefix is for private functions only`,
    `${SOURCE_PATH}:2 StdFhevmThing._publicHelper is public and starts with "_": the prefix is for private functions only`,
    `${SOURCE_PATH}:2 StdFhevmThing._externalHelper is external and starts with "_": the prefix is for private functions only`,
  ]);
});
