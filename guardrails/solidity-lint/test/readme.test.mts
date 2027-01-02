import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { RULES } from '../rules.mts';
import { writeProject } from './project.mts';

const FOLDER = resolve(import.meta.dirname, '..');
const readme = readFileSync(join(FOLDER, 'README.md'), 'utf8');
const example = /```ts\n([\s\S]*?)```/.exec(readme)?.[1] ?? '';

const TOKEN = `pragma solidity ^0.8.24;
import {UUPSUpgradeable} from "../lib/UUPSUpgradeable.sol";
contract Token is UUPSUpgradeable {
    modifier onlyMinter() { _; }
    constructor() { _disableInitializers(); }
    function mint(address to, uint256 amount) external onlyMinter {}
    function transfer(address to, uint256 amount) external {}
}`;

/**
 * Runs the example of the README on a project that it fits, with one text replaced.
 */
function _run(
  from: string,
  to: string,
): {
  readonly status: number | undefined;
  readonly output: string;
} {
  assert.ok(TOKEN.includes(from), from);
  const folder = writeProject({
    'lib/UUPSUpgradeable.sol':
      'pragma solidity ^0.8.24;\nabstract contract UUPSUpgradeable { function _disableInitializers() internal {} }',
    'test/Helper.sol': 'pragma solidity ^0.8.24;\nlibrary Helper {}',
    'src/Token.sol': TOKEN.replace(from, to),
    'solidity-lint.config.mts': example,
  });
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(FOLDER, 'cli.mts'), folder], {
    encoding: 'utf8',
  });

  return {
    status: status ?? undefined,
    output: stdout + stderr,
  };
}

describe('the README', () => {
  it('names every rule, and no other', () => {
    const table = readme.slice(readme.indexOf('## The rules'), readme.indexOf('## Run it'));
    const named = [...table.matchAll(/^\| `([a-z-]+)`/gm)].map(([, name]: RegExpExecArray) => name);

    assert.deepEqual(new Set(named), new Set(Object.keys(RULES)));
    assert.equal(named.length, Object.keys(RULES).length);
  });

  it('gives an example that accepts right code', () => {
    const { status, output } = _run('', '');

    assert.equal(status, 0, output);
  });

  const mistakes = {
    'write-checks-its-caller': ['external onlyMinter', 'external'],
    'implementation-is-locked': ['_disableInitializers();', ''],
    'source-never-imports-tests': ['contract Token', 'import {Helper} from "../test/Helper.sol";\ncontract Token'],
  } as const;
  for (const [check, [from, to]] of Object.entries(mistakes))
    it(`gives an example whose check ${check} sees the mistake`, () => {
      const { status, output } = _run(from, to);

      assert.equal(status, 1, output);
      assert.match(output, new RegExp(`❌ ${check}`));
    });
});
