import type { AstNode, ContractDefinition } from '../ast.ts';
import type { Check, CheckReport } from '../check.ts';
import type { Finding } from '../rules.ts';
import type { Project, SourceFile } from '../project.ts';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { isContract, walk } from '../ast.ts';
import { runCheck } from '../check.ts';
import { loadProject } from '../project.ts';
import { RULES } from '../rules.ts';
import { projectOf, SOLC, writeProject } from './project.ts';

type Reference = AstNode & {
  readonly name: string;
  readonly referencedDeclaration: number;
};

const FOLDER = resolve(import.meta.dirname, '..');

const check: Check = {
  name: 'internal-only',
  rule: 'function-visibility',
  options: {
    functions: { files: /^src\// },
    allowed: ['internal'],
  },
  why: 'The reason.',
};

describe('a check', () => {
  const project = projectOf('contract A {\n  // é → é\n  function a() external {}\n}');
  const accept = (...elements: string[]): CheckReport =>
    runCheck(project, {
      ...check,
      exceptions: [
        {
          reason: 'Known.',
          elements,
        },
      ],
    });

  it('gives the line, even after letters of several bytes', () =>
    assert.deepEqual(runCheck(project, check).problems, ['src/A.sol:4 A.a(): is external, not internal']));

  it('accepts an exception, and counts it', () => {
    const { problems, accepted } = accept('A.a()');

    assert.deepEqual(problems, []);
    assert.equal(accepted, 1);
  });

  it('refuses an exception that matches nothing any more', () =>
    assert.match(accept('A.a()', 'A.gone()').problems.join('\n'), /"A\.gone\(\)" matches nothing any more/));

  it('fails when it examined nothing', () => {
    const renamed: Check = {
      ...check,
      options: {
        functions: { files: /^contracts\// },
        allowed: ['internal'],
      },
    };

    assert.match(
      runCheck(project, renamed).problems.join('\n'),
      /examined nothing in src, .* looked for .*files: \/\^contracts\\\/\//,
    );
  });

  it('fails when a base contract is missing or is another node, instead of ignoring it', () => {
    const inherits = projectOf(
      'contract A { function f() public virtual {} } contract B is A { function f() public override {} }',
    );
    const withNodeOf = (nodeOf: Project['nodeOf']): Project => Object.assign({}, inherits, { nodeOf });
    const callsSuper: Check = {
      name: 'calls-super',
      rule: 'override-calls-super',
      options: {
        contracts: {
          files: /^src\//,
          names: /^B$/,
        },
      },
      why: 'The reason.',
    };
    const withExtendsFrom: Check = {
      name: 'no-state',
      rule: 'no-state-variable',
      options: {
        contracts: {
          files: /^src\//,
          extendsFrom: /^src\//,
        },
      },
      why: 'The reason.',
    };
    const anotherNode = withNodeOf(() => ({
      id: 1,
      nodeType: 'Literal',
      src: '0:0:0',
    }));

    assert.equal(runCheck(inherits, callsSuper).problems.length, 1);
    assert.throws(() => inherits.nodeOf(-1), /have no node -1/);
    assert.throws(() => runCheck(anotherNode, callsSuper), /overrides a Literal/);
    assert.throws(() => runCheck(anotherNode, withExtendsFrom), /base of B is a Literal/);
  });
});

describe('a project', () => {
  const source = 'pragma solidity ^0.8.24;';

  it('must compile', () => {
    const root = writeProject({ 'src/A.sol': `${source}\ncontract A { Missing x; }` });

    assert.throws(() => loadProject(root), /does not compile, 1 error\(s\)\. First: .*Identifier not found/s);
  });

  it('needs a solc version, from foundry.toml or from the config', () => {
    const root = writeProject({
      'foundry.toml': '[profile.default]\nsrc = "src"\nevm_version = "cancun"\n',
      'src/A.sol': source,
    });

    assert.throws(() => loadProject(root), /gives no solc version/);
    assert.equal(loadProject(root, { solc: SOLC }).files.length, 1);
  });

  it('takes its sources from the profile', () => {
    const root = writeProject({
      'foundry.toml': `[profile.default]\nsrc = "src"\nsolc_version = "${SOLC}"\n[profile.other]\nsrc = "other"\n`,
      'src/A.sol': source,
      'other/B.sol': source,
    });

    assert.equal(loadProject(root, { profile: 'other' }).src, 'other');
    assert.deepEqual(
      loadProject(root, { profile: 'other' }).files.map(({ path }: { readonly path: string }) => path),
      ['other/B.sol'],
    );
  });

  it('reads the file that is shipped, not the one that a remapping swaps in for the tests', () => {
    const root = writeProject({
      'remappings.txt': 'src/Shipped.sol=test/Swapped.sol',
      'src/A.sol': `${source}\nimport {Shipped} from "./Shipped.sol";\ncontract A is Shipped {}`,
      'src/Shipped.sol': `${source}\ncontract Shipped {}`,
      'test/Swapped.sol': `${source}\ncontract Shipped { function swapped() external {} }`,
    });
    const project = loadProject(root);
    const bases = project.files
      .flatMap(({ tree }: SourceFile) => tree.nodes)
      .filter(isContract)
      .flatMap(({ linearizedBaseContracts }: ContractDefinition) => linearizedBaseContracts)
      .map((id: number) => project.pathOf(project.nodeOf(id)));

    assert.deepEqual([...new Set(bases)].sort(), ['src/A.sol', 'src/Shipped.sol']);
  });
});

describe('a dependency', () => {
  const source = 'pragma solidity ^0.8.24;';
  // Each name is used once: a reference that gives another node gives another name.
  const files = {
    'remappings.txt': 'dep/=lib/dep/',
    'lib/dep/Far.sol': `${source}\nabstract contract Far { uint256 public constant FAR = 1; function far() public virtual { assembly { let y := 1 } } }`,
    'lib/dep/Near.sol': `${source}\nimport {Far} from "./Far.sol";\nstruct Pair { uint256 left; }\nabstract contract Near is Far { function near() public virtual {} }`,
    'src/A.sol': `${source}\nimport {Near, Pair} from "dep/Near.sol";\ncontract A is Near { Pair pair; function near() public override {} function far() public override { FAR; assembly { let z := 1 } } }`,
    'src/B.sol': `${source}\nimport {A} from "./A.sol";\ncontract B is A {}`,
  };
  const project = loadProject(writeProject(files));
  const own = project.files.flatMap(({ tree }: SourceFile) => [...walk(tree)]);

  it('gives the right node for every reference of our sources', () => {
    const names = own
      .filter((node: AstNode): node is Reference => ['Identifier', 'IdentifierPath'].includes(node.nodeType))
      .filter(({ referencedDeclaration }: Reference) => referencedDeclaration > 0)
      .map(({ name, referencedDeclaration }: Reference) => [
        name,
        (project.nodeOf(referencedDeclaration) as AstNode & { readonly name: string }).name,
      ]);

    assert.ok(['Near', 'Pair', 'FAR', 'A'].every((name: string) => names.some(([used]: string[]) => used === name)));
    assert.deepEqual(
      names.filter(([used, declared]: string[]) => used !== declared),
      [],
    );
  });

  it('gives the path of a base contract, even behind another dependency', () => {
    const b = own.filter(isContract).find(({ name }: ContractDefinition) => name === 'B');

    assert.deepEqual(
      b?.linearizedBaseContracts.map((id: number) => project.pathOf(project.nodeOf(id))),
      ['src/B.sol', 'src/A.sol', 'lib/dep/Near.sol', 'lib/dep/Far.sol'],
    );
  });

  it('is seen by the rules', () => {
    const contracts = { files: /^src\/A/ };

    assert.deepEqual(
      RULES['override-calls-super'](project, { contracts }).findings.map(({ element }: Finding) => element),
      ['A.near()', 'A.far()'],
    );
    assert.deepEqual(
      RULES['required-constant'](project, {
        contracts,
        constant: 'FAR',
      }).findings,
      [],
    );
  });

  it('is refused when it no longer matches our sources', () => {
    const root = writeProject(files);
    const changed = loadProject(root);
    writeFileSync(
      join(root, 'lib/dep/Near.sol'),
      files['lib/dep/Near.sol'].replace('struct', 'struct New { uint256 x; }\nstruct'),
    );

    assert.throws(
      () => RULES['override-calls-super'](changed, { contracts: { files: /^src\/A/ } }),
      /Two runs of solc on this project disagree/,
    );
  });

  it('must compile, even when our sources have no error', () => {
    const root = writeProject({
      ...files,
      'lib/dep/Far.sol': `${files['lib/dep/Far.sol']}\ncontract Wrong { Missing x; }`,
    });

    assert.throws(() => loadProject(root), /does not compile/);
  });
});

describe('the command', () => {
  const run = (
    ...folders: string[]
  ): {
    readonly status: number | undefined;
    readonly output: string;
  } => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [join(FOLDER, 'cli.ts'), ...folders], {
      encoding: 'utf8',
    });

    return {
      status: status ?? undefined,
      output: stdout + stderr,
    };
  };
  const config = (allowed: string): string => `export default { checks: [{
    name: 'the-check', rule: 'function-visibility', why: 'The reason.',
    options: { functions: { files: /^src/ }, allowed: ['${allowed}'] } }] };`;
  const source = 'pragma solidity ^0.8.24;\ncontract A { function a() external {} }';

  it('fails and gives the reason, even when a later folder passes', () => {
    const wrong = writeProject({
      'src/A.sol': source,
      'solidity-rules.config.ts': config('internal'),
    });
    const right = writeProject({
      'src/A.sol': source,
      'solidity-rules.config.ts': config('external'),
    });
    const { status, output } = run(wrong, right);

    assert.equal(status, 1);
    assert.match(output, /❌ the-check: The reason\.\n\s+src\/A\.sol:2 A\.a\(\)/);
    assert.equal(run(right).status, 0);
  });

  it('reports every folder, in order, and fails when one of them cannot be checked', () => {
    const right = (): string =>
      writeProject({
        'src/A.sol': source,
        'solidity-rules.config.ts': config('external'),
      });
    const broken = writeProject({
      'src/A.sol': 'not Solidity',
      'solidity-rules.config.ts': config('external'),
    });
    const [first, last] = [right(), right()];
    const { status, output } = run(first, broken, last);

    assert.equal(status, 1);
    assert.match(output, /does not compile/);
    assert.equal(output.match(/✅ the-check/g)?.length, 2);
    assert.ok(output.indexOf(first) < output.indexOf(last));
  });

  it('fails without a folder, a config or a check', () => {
    assert.equal(run().status, 2);

    const noConfig = run(writeProject({}));
    assert.equal(noConfig.status, 1);
    assert.match(noConfig.output, /Create it, for example/);

    assert.equal(run(writeProject({ 'solidity-rules.config.ts': 'export default { checks: [] };' })).status, 1);
  });
});

describe('this folder', () => {
  it('imports only Node and itself', () => {
    const imports = readdirSync(FOLDER)
      .filter((file: string) => file.endsWith('.ts'))
      .flatMap((file: string) => [...readFileSync(join(FOLDER, file), 'utf8').matchAll(/ from '([^']+)';$/gm)])
      .map((match: RegExpExecArray) => match[1] ?? '');

    assert.ok(imports.length > 0);
    assert.deepEqual(
      imports.filter((name: string) => !/^(?:node:|\.\/[\w-]+\.ts$|<path to this folder>)/.test(name)),
      [],
      'This folder is copied as it is into other repositories: put what concerns one project in its config.',
    );
  });
});
