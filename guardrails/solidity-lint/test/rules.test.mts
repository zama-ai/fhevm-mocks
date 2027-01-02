import type { Finding, RuleName, RuleOptions, RuleResult } from '../rules.mts';
import type { Project } from '../project.mts';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadProject } from '../project.mts';
import { RULES } from '../rules.mts';
import { projectOf, writeProject } from './project.mts';

const files = /^src\//;

type Expected = {
  readonly examined: number;
  readonly found: readonly string[];
};

function _expect<Name extends RuleName>(
  project: Project,
  name: Name,
  options: RuleOptions<Name>,
): (expected: Expected) => void {
  const rule = RULES[name] as (project: Project, options: unknown) => RuleResult;
  const { examined, findings } = rule(project, options);

  return (expected: Expected) =>
    assert.deepEqual(
      {
        examined,
        found: findings.map(({ element }: Finding) => element),
      },
      expected,
    );
}

describe('the rules', () => {
  it('function-visibility', () => {
    const project = projectOf('contract A { constructor() {} function a() internal {} function b() external {} }');

    _expect(project, 'function-visibility', {
      functions: { files },
      allowed: ['internal'],
    })({
      examined: 2,
      found: ['A.b()'],
    });
  });

  it('underscore-is-private accepts a hook, which Solidity cannot make private', () => {
    const project = projectOf(`
      contract A { function _hook() internal virtual {} function _a() private {} function _b() internal {} }
      contract B is A { function _hook() internal override {} }`);

    _expect(project, 'underscore-is-private', { functions: { files } })({
      examined: 4,
      found: ['A._b()'],
    });
  });

  it('required-modifier skips a function without a body', () =>
    _expect(projectOf('interface I { function a() external; }'), 'required-modifier', {
      functions: { files },
      modifiers: ['m'],
    })({
      examined: 0,
      found: [],
    }));

  it('required-modifier judges only the selected functions', () => {
    const project = projectOf(`
      contract A {
        modifier m() { _; }
        modifier n() { _; }
        modifier other() { _; }
        function a() internal m {}
        function a2() internal other n {}
        function b() internal {}
        function b2() internal other {}
        function c() internal view {}
        function _d() internal {}
      }`);

    _expect(project, 'required-modifier', {
      functions: {
        files,
        names: /^[^_]/,
        visibility: ['internal'],
        stateMutability: ['nonpayable'],
      },
      modifiers: ['m', 'n'],
    })({
      examined: 4,
      found: ['A.b()', 'A.b2()'],
    });
  });

  it('forbidden-type reads parameters, returned values, and arrays', () => {
    const project = projectOf(`
      contract A {
        function a(bytes32 x) internal {}
        function b() internal returns (bytes32[] memory) {}
        function c(uint256 x) internal {}
      }`);

    _expect(project, 'forbidden-type', {
      functions: { files },
      type: /^bytes32(\[\])?$/,
    })({
      examined: 3,
      found: ['A.a(bytes32)', 'A.b()'],
    });
  });

  it('function-shape', () => {
    const shape = {
      functions: {
        files,
        names: /^setUp$/,
      },
      visibility: 'public',
      virtual: true,
      emptyBody: true,
    } as const;
    const check = (source: string, found: readonly string[]): void =>
      _expect(
        projectOf(source),
        'function-shape',
        shape,
      )({
        examined: 1,
        found,
      });

    check('contract A { function setUp() public virtual {} }', []);
    check('contract A { function setUp() external virtual {} }', ['A.setUp()']);
    check('contract A { function setUp() public {} }', ['A.setUp()']);
    check('contract A { uint256 x; function setUp() public virtual { x = 1; } }', ['A.setUp()']);
  });

  it('parameter-name judges only the parameters of the type', () => {
    const project = projectOf('contract A { function a(address user, address target, uint256 n) internal {} }');

    _expect(project, 'parameter-name', {
      functions: { files },
      type: /^address$/,
      name: /^user$/,
    })({
      examined: 2,
      found: ['A.a(address,address,uint256) target'],
    });
  });

  it('require-message ignores a custom error, which has no text', () => {
    const project = projectOf(`
      contract A {
        function a(bool x) internal pure { require(x, "A: no"); require(x, "no"); require(x); }
      }`);

    _expect(project, 'require-message', {
      functions: { files },
      format: (contractName: string) => new RegExp(`^${contractName}: `),
    })({
      examined: 2,
      found: ['A.a(bool)'],
    });
  });

  it('no-state-variable judges only the heirs, and accepts what is not in storage', () => {
    const project = loadProject(
      writeProject({
        'src/base/Base.sol': 'pragma solidity ^0.8.24;\ncontract Base { uint256 inBase; }',
        'src/A.sol': `pragma solidity ^0.8.24;
          import {Base} from "./base/Base.sol";
          contract Middle is Base { uint256 constant C = 1; uint256 immutable I = 2; }
          contract Heir is Middle { mapping(address => uint256) inHeir; }
          contract Other { uint256 inOther; }`,
      }),
    );

    _expect(project, 'no-state-variable', {
      contracts: {
        files,
        extendsFrom: /^src\/base\//,
      },
    })({
      examined: 2,
      found: ['Heir.inHeir'],
    });
  });

  it('required-constant accepts an inherited one, and refuses a private one', () => {
    const project = projectOf(`
      contract A { bool public constant MARK = true; }
      contract B is A {}
      contract C { bool private constant MARK = true; }
      contract D { bool public MARK = true; }`);

    _expect(project, 'required-constant', {
      contracts: { files },
      constant: 'MARK',
    })({
      examined: 4,
      found: ['C', 'D'],
    });
  });

  it('override-calls-super ignores the override of a function that has no body', () => {
    const project = projectOf(`
      interface I { function declared() external; }
      contract A is I {
        function declared() external {}
        function a() public virtual {}
        function b() public virtual {}
        function c() public virtual {}
      }
      contract B is A {
        function a() public override { super.a(); }
        function b() public override { super.a(); }
        function c() public override {}
      }`);

    _expect(project, 'override-calls-super', { contracts: { files } })({
      examined: 3,
      found: ['B.b()', 'B.c()'],
    });
  });

  it('import-boundary reads the file that is imported, through a remapping too', () => {
    const empty = 'pragma solidity ^0.8.24;';
    const project = loadProject(
      writeProject({
        'remappings.txt': 'lib/=src/other/',
        'src/shared/A.sol': `${empty}\nimport "./B.sol";\nimport "lib/C.sol";`,
        'src/shared/B.sol': empty,
        'src/other/C.sol': empty,
      }),
    );

    _expect(project, 'import-boundary', {
      files: /^src\/shared\//,
      allowed: /^src\/shared\//,
    })({
      examined: 2,
      found: ['src/shared/A.sol -> src/other/C.sol'],
    });
  });
});

describe('the rules on upgradeable contracts', () => {
  it('constructor-calls accepts an inherited constructor, and refuses a call that may not run', () => {
    const project = projectOf(`
      abstract contract Base { function lock() internal {} }
      contract Locked is Base { constructor() { lock(); } }
      contract Heir is Locked { constructor() {} }
      contract None is Base {}
      contract Other is Base { constructor() { other(); } function other() private {} function f() external { lock(); } }
      contract Maybe is Base { constructor(bool yes) { if (yes) { lock(); } } }
      interface NotDeployed {}
      library NotAlone {}`);

    _expect(project, 'constructor-calls', {
      contracts: { files },
      function: 'lock',
    })({
      examined: 5,
      found: ['None', 'Other', 'Maybe'],
    });
  });

  it('storage-location compares the constant with the name, and refuses the same name twice', () => {
    // The example of the ERC-7201 text.
    const right = '0x183a6125c38840424c4a85fa12bab2ab606c4b6d0e7cc73c0c06ba5300eab500';
    const contract = (name: string, location: string): string => `
      contract ${name} {
        bytes32 private constant LOCATION = ${location};
        /// @custom:storage-location erc7201:example.main
        struct Main { uint256 x; }
        struct NotStored { uint256 x; }
      }`;
    const judge = (source: string): ((expected: Expected) => void) =>
      _expect(projectOf(source), 'storage-location', { contracts: { files } });

    judge(contract('A', right))({
      examined: 1,
      found: [],
    });
    judge(contract('A', right.replace('b500', 'b400')))({
      examined: 1,
      found: ['A.Main'],
    });
    judge(contract('A', right) + contract('B', right))({
      examined: 2,
      found: ['B.Main'],
    });
  });
});
