import type { SourceErrors } from '../base/error-pages.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { errorViolations, errorsOfSourceUnit, renderErrorPage } from '../base/error-pages.ts';

// A source, and the AST that solc gives for it: byte offsets into the source, as `start:length:file`.
const SOURCE = [
  'library LibDemo {',
  '    /// @notice Returned if the index is past the end.',
  '    /// @param index The index read.',
  '    error IndexOutOfBounds(uint256 index, uint256 length);',
  '    error Undocumented(uint256 value);',
  '}',
].join('\n');

/**
 * The `start:length:0` of the first occurrence of `text` in the source.
 */
function _src(text: string): string {
  const start = Buffer.from(SOURCE.slice(0, SOURCE.indexOf(text)), 'utf8').length;
  return `${String(start)}:${String(Buffer.from(text, 'utf8').length)}:0`;
}

const _parameter = (
  name: string,
  type: string,
): {
  name: string;
  typeDescriptions: { typeString: string };
} => ({
  name,
  typeDescriptions: { typeString: type },
});

const AST = {
  nodeType: 'SourceUnit',
  nodes: [
    {
      nodeType: 'ContractDefinition',
      name: 'LibDemo',
      nodes: [
        {
          nodeType: 'ErrorDefinition',
          name: 'IndexOutOfBounds',
          src: _src('error IndexOutOfBounds(uint256 index, uint256 length);'),
          documentation: { text: ' @notice Returned if the index is past the end.\n @param index The index read.' },
          parameters: { parameters: [_parameter('index', 'uint256'), _parameter('length', 'uint256')] },
        },
        {
          nodeType: 'ErrorDefinition',
          name: 'Undocumented',
          src: _src('error Undocumented(uint256 value);'),
          parameters: { parameters: [_parameter('value', 'uint256')] },
        },
      ],
    },
  ],
};

const _read = (): SourceErrors =>
  errorsOfSourceUnit({
    ast: AST,
    sourcePath: 'pkg/src/LibDemo.sol',
    sourceText: SOURCE,
  });

test('an error is read from the AST: its declaration, its notice and its params', () => {
  assert.deepEqual(_read().errors[0], {
    name: 'IndexOutOfBounds',
    container: 'LibDemo',
    source: 'pkg/src/LibDemo.sol',
    line: 4,
    declaration: 'error IndexOutOfBounds(uint256 index, uint256 length)',
    parameters: [
      {
        name: 'index',
        type: 'uint256',
      },
      {
        name: 'length',
        type: 'uint256',
      },
    ],
    notice: 'Returned if the index is past the end.',
    params: { index: 'The index read.' },
  });
});

test('an error with no @notice is a violation; a parameter with no @param is not', () => {
  assert.deepEqual(errorViolations(_read()), [
    'pkg/src/LibDemo.sol:5 error Undocumented has no NatSpec @notice: say when the error is raised, with /// @notice',
  ]);
});

test('the page lists the errors by contract, with only the text of the sources', () => {
  const page = renderErrorPage({
    spec: {
      title: 'Errors',
      intro: 'The intro.',
    },
    errors: _read().errors.slice(0, 1),
  });

  assert.match(page, /^# Errors\n/);
  assert.match(page, /## LibDemo\n\nDeclared in `pkg\/src\/LibDemo\.sol`\./);
  assert.match(
    page,
    /```solidity\nerror IndexOutOfBounds\(uint256 index, uint256 length\);\n```\n\nReturned if the index/,
  );
  assert.match(page, /\| `index` \| The index read\. \|\n\| `length` \| {2}\|/);
});
