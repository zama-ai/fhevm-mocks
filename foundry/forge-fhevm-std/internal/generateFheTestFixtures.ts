// Generates test/shared/FHETestFixtures.sol from fhetest-deployments.json at the workspace root.
//
// fhetest-deployments.json is the one place a person writes where each FHETest contract is, and the blocks it was
// deployed and seeded at (`fhevm-npm check fhetest-deployments` proves them on chain). The fork tests need those
// values as Solidity constants (`IFHETest internal constant FHE_TEST = IFHETest(FHETestFixtures.SEPOLIA)`), which a
// `vm.readFile` at run time cannot give, so this generator writes them, as generateStdFhevmChains.ts writes the
// devnet fixture beside it.
//
// The name of each constant is the forge-std alias of its chain, upper-cased: internal/fhevm-chain-aliases.json gives
// it by group and host key, so `testnet.ethereum_sepolia` gives SEPOLIA. Two deployments with one alias, or a
// deployment whose host has no alias, stop the generator. So do two different senders: the tests read one SENDER.
//
// The output is already in `forge fmt` form, so the `forge fmt` that the npm script runs after it changes nothing and
// `--check` can compare bytes.

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

////////////////////////////////////////////////////////////////////////////////

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WORKSPACE_ROOT = join(ROOT, '..', '..');

export const DEPLOYMENTS_PATH = join(WORKSPACE_ROOT, 'fhetest-deployments.json');
export const ALIASES_PATH = join(ROOT, 'internal', 'fhevm-chain-aliases.json');
export const OUTPUT_PATH = join(ROOT, 'test', 'shared', 'FHETestFixtures.sol');

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const ALIAS = /^[a-z][a-z0-9_]*$/;

////////////////////////////////////////////////////////////////////////////////

/** One deployment of fhetest-deployments.json, with the constant name that the generator gives it. */
type Fixture = {
  readonly key: string;
  readonly name: string;
  readonly chainId: number;
  readonly address: string;
  readonly sender: string;
  readonly deployedAtBlock: number;
  readonly seededAtBlock: number;
};

/** The EIP-55 checksummed form of an address. */
export type ChecksumOf = (address: string) => string;

export type RenderInput = {
  /** The parsed fhetest-deployments.json. */
  readonly deployments: unknown;
  /** The parsed internal/fhevm-chain-aliases.json. */
  readonly aliases: unknown;
  /**
   * Gives the checksummed form of each address, which solc requires of an address literal. Undefined: no check.
   */
  readonly checksumOf?: ChecksumOf | undefined;
};

export type GenerateStatus = 'written' | 'identical' | 'different';

////////////////////////////////////////////////////////////////////////////////

function _fail(message: string): never {
  throw new Error(`generateFheTestFixtures: ${message}`);
}

function _isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A value of a parsed JSON file, and where it sits in the file, for the error message. */
type FieldInput = {
  readonly value: unknown;
  readonly where: string;
};

function _objectAt({ value, where }: FieldInput): Readonly<Record<string, unknown>> {
  if (!_isObject(value)) _fail(`${where}: expected an object`);

  return value;
}

function _chainId({ value, where }: FieldInput): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) _fail(`${where}: expected a chain id`);

  return value;
}

function _block({ value, where }: FieldInput): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    _fail(`${where}: expected a block number`);

  return value;
}

type AddressInput = FieldInput & {
  readonly checksumOf: ChecksumOf | undefined;
};

function _address({ value, where, checksumOf }: AddressInput): string {
  if (typeof value !== 'string' || !ADDRESS.test(value)) _fail(`${where}: expected a 0x-prefixed 20-byte address`);

  if (checksumOf !== undefined) {
    const checksummed = checksumOf(value);

    if (checksummed !== value) _fail(`${where}: ${value} is not checksummed, solc wants ${checksummed}`);
  }

  return value;
}

/**
 * The checksummed form of an address, from `cast to-check-sum-address`: Foundry is there wherever the fixtures are
 * generated, and node:crypto has no keccak-256.
 */
export function castChecksumOf(value: string): string {
  const result = spawnSync('cast', ['to-check-sum-address', value], {
    encoding: 'utf8',
  });

  if (result.status !== 0) {
    const reason = result.stderr === '' ? String(result.error) : result.stderr;

    _fail(`cast to-check-sum-address ${value} failed: ${reason}`);
  }

  return result.stdout.trim();
}

/**
 * A number as forge fmt keeps it with `number_underscore = "preserve"`, grouped by thousands as the file always was:
 * 11772023 → 11_772_023.
 */
function _grouped(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '_');
}

////////////////////////////////////////////////////////////////////////////////

type AliasOfInput = {
  readonly aliases: Readonly<Record<string, unknown>>;
  readonly group: string;
  readonly host: string;
};

function _aliasOf(input: AliasOfInput): string {
  const where = `fhevm-chain-aliases.json ${input.group}.${input.host}.alias`;
  const groupAliases = input.aliases[input.group];
  const entry = _isObject(groupAliases) ? groupAliases[input.host] : undefined;
  const alias = _isObject(entry) ? entry.alias : undefined;

  if (typeof alias !== 'string' || !ALIAS.test(alias)) {
    _fail(
      `${where}: no alias, so no constant name. Is the host in fhevm-chains.config.json? Run generate:chain-aliases.`,
    );
  }

  return alias;
}

function _fixturesOf(input: RenderInput): readonly Fixture[] {
  const document = _objectAt({
    value: input.deployments,
    where: 'fhetest-deployments.json',
  });
  const networks = _objectAt({
    value: document.networks,
    where: 'fhetest-deployments.json networks',
  });
  const aliases = _objectAt({
    value: input.aliases,
    where: 'fhevm-chain-aliases.json',
  });
  const fixtures: Fixture[] = [];

  for (const [group, hosts] of Object.entries(networks)) {
    const groupEntries = _objectAt({
      value: hosts,
      where: `networks.${group}`,
    });

    for (const [host, value] of Object.entries(groupEntries)) {
      const where = `fhetest-deployments.json networks.${group}.${host}`;
      const entry = _objectAt({
        value,
        where,
      });

      fixtures.push({
        key: `${group}.${host}`,
        name: _aliasOf({
          aliases,
          group,
          host,
        }).toUpperCase(),
        chainId: _chainId({
          value: entry.chainId,
          where: `${where}.chainId`,
        }),
        address: _address({
          value: entry.address,
          where: `${where}.address`,
          checksumOf: input.checksumOf,
        }),
        sender: _address({
          value: entry.sender,
          where: `${where}.sender`,
          checksumOf: input.checksumOf,
        }),
        deployedAtBlock: _block({
          value: entry.deployedAtBlock,
          where: `${where}.deployedAtBlock`,
        }),
        seededAtBlock: _block({
          value: entry.seededAtBlock,
          where: `${where}.seededAtBlock`,
        }),
      });
    }
  }

  return fixtures;
}

function _checkFixtures(fixtures: readonly Fixture[]): string {
  const [first] = fixtures;

  if (first === undefined) _fail('fhetest-deployments.json holds no deployment');

  const byName = new Map<string, string>();

  for (const fixture of fixtures) {
    const other = byName.get(fixture.name);

    if (other !== undefined) _fail(`${other} and ${fixture.key} both give the constant ${fixture.name}`);

    byName.set(fixture.name, fixture.key);
  }

  const senders = new Set(fixtures.map((fixture: Fixture) => fixture.sender.toLowerCase()));

  if (senders.size > 1) {
    _fail('the deployments have different senders, and the tests read one SENDER: give FHETestFixtures one per chain');
  }

  return first.sender;
}

////////////////////////////////////////////////////////////////////////////////

const HEADER = [
  '// SPDX-License-Identifier: BSD-3-Clause-Clear',
  'pragma solidity ^0.8.24;',
  '',
  '// GENERATED by `npm run generate:fhetest-fixtures` from fhetest-deployments.json at the workspace root. Never edit:',
  '// change that file, then run the command. Each name is the forge-std alias of the chain, upper-cased.',
  '',
  '/**',
  ' * @notice The `FHETest` contracts the fork suites read on live chains: where each one is, the blocks it was',
  ' *         deployed and seeded at, and the account its values were set for.',
  ' *',
  ' * @dev Each `FHETest` is test/fheTest/FHETest.sol, deployed and seeded by test/fheTest/deploy.sh.',
  ' *      `fhevm-npm check fhetest-deployments` proves the blocks on chain.',
  ' *',
  ' * @dev `SENDER` IS PART OF THE FIXTURE. `initFheTest` mints the handles of the account that calls it, so a',
  ' *      suite that reads them must name that account: another address finds no handle.',
  ' *',
  ' * @dev A SUITE MUST FORK AT OR AFTER `*_SEEDED_AT`. Before that block the contract holds nothing for `SENDER`,',
  ' *      and before `*_DEPLOYED_AT` it does not exist. `fhevm-npm check fhetest-consistency` holds every block',
  ' *      that ALL_TESTS.json pins for these suites to it.',
  ' */',
  'library FHETestFixtures {',
] as const;

/**
 * The text of FHETestFixtures.sol for the parsed deployments and aliases. Pure: it reads and writes nothing.
 */
export function renderFheTestFixtures(input: RenderInput): string {
  const fixtures = _fixturesOf(input);
  const sender = _checkFixtures(fixtures);
  const lines: string[] = [
    ...HEADER,
    '    /// @dev The account that deployed and seeded every `FHETest` below.',
    `    address internal constant SENDER = ${sender};`,
  ];

  for (const fixture of fixtures) {
    lines.push(
      '',
      `    /// @dev \`${fixture.key}\` of fhetest-deployments.json: chain ${String(fixture.chainId)}.`,
      `    address internal constant ${fixture.name} = ${fixture.address};`,
      `    uint256 internal constant ${fixture.name}_DEPLOYED_AT = ${_grouped(fixture.deployedAtBlock)};`,
      `    uint256 internal constant ${fixture.name}_SEEDED_AT = ${_grouped(fixture.seededAtBlock)};`,
    );
  }

  lines.push('}', '');

  return lines.join('\n');
}

export type GenerateOptions = {
  /** Compare only: write nothing. */
  readonly check: boolean;
};

/**
 * Writes test/shared/FHETestFixtures.sol, or with `check` only compares it with what the JSON files give.
 */
export function generateFheTestFixtures(options: GenerateOptions): GenerateStatus {
  const rendered = renderFheTestFixtures({
    deployments: JSON.parse(readFileSync(DEPLOYMENTS_PATH, 'utf8')) as unknown,
    aliases: JSON.parse(readFileSync(ALIASES_PATH, 'utf8')) as unknown,
    checksumOf: castChecksumOf,
  });
  let current: string | undefined;

  try {
    current = readFileSync(OUTPUT_PATH, 'utf8');
  } catch {
    current = undefined;
  }

  if (current === rendered) return 'identical';

  if (options.check) return 'different';

  writeFileSync(OUTPUT_PATH, rendered, 'utf8');

  return 'written';
}
