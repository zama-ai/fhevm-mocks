// NR-91: forge-fhevm-std's chain table, StdFhevmChains.sol, carries the addresses fhevm-chains.config.json gives.
//
// The config is the one source of every deployed address (it is rendered from the protocol registry, and
// `check fhevm-chains-origin` holds it to the registry). Solidity cannot read JSON, so the table is a copy, generated
// by forge-fhevm-std's `generate:std-fhevm-chains`. This compares the two independently of that generator, entry by
// entry and in both directions, so a table the generator did not write, or wrote from a stale config, still fails.
//
// Compared, per (network group, chain ID): the five host contracts and `kmsGeneration` (`address(0)` when the
// host has none), the gateway's `decryption` and `inputVerification`, and the group's relayer URL. Not compared:
// the `local` group, which no config describes, and `rpcUrl`, which the config does not hold.
//
// The groups of PRIVATE_GROUPS (devnet) are not for the public (fix proposal FP-9): the published table holds
// none of their entries, and the test-side fixture PRIVATE_CHAINS_FILE carries them, compared the same way.

import type { Violation } from '../diagnostics.ts';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHAINS_CONFIG_FILE, chainsConfigPath } from '../fhevm-chains.ts';

export const RULE = 'NR-91';

/** The Solidity table, relative to the workspace root. */
export const FORGE_STD_CHAINS_FILE = 'foundry/forge-fhevm-std/pkg/src/StdFhevmChains.sol';

/** The test-side fixture of the groups kept out of the published table, relative to the workspace root. */
export const PRIVATE_CHAINS_FILE = 'foundry/forge-fhevm-std/test/shared/DevnetChains.sol';

/** The private file that declares the constants of PRIVATE_GROUPS, relative to the workspace root. */
export const PRIVATE_GROUPS_FILE = 'foundry/forge-fhevm-std/pkg/src/_private/FhevmPrivateGroups.sol';

/** The host contracts the table names, with the same keys as `networks.<group>.hosts.<alias>.contracts`. */
const HOST_FIELDS = ['acl', 'fhevmExecutor', 'inputVerifier', 'kmsVerifier', 'protocolConfig', 'kmsGeneration'];

/** The gateway contracts the table names, with the same keys as `networks.<group>.gateway.contracts`. */
const GATEWAY_FIELDS = ['decryption', 'inputVerification'];

const ZERO = 'address(0)';

type ConfigContracts = Readonly<Record<string, { readonly address?: string } | undefined>>;
type ConfigNetwork = {
  readonly relayerUrl?: string;
  readonly gateway?: { readonly contracts?: ConfigContracts };
  readonly hosts?: Readonly<
    Record<
      string,
      {
        readonly id?: number;
        readonly contracts?: ConfigContracts;
      }
    >
  >;
};
type ChainsConfig = { readonly networks?: Readonly<Record<string, ConfigNetwork>> };

/** One `FhevmChainData({ ... })` literal of the table, with its fields as written. */
export type TableEntry = {
  readonly group: string;
  readonly chainId: number;
  readonly line: number;
  readonly fields: ReadonlyMap<string, string>;
};

export type ForgeStdChainsInspection = {
  readonly checkedKeys: readonly string[];
  readonly violations: readonly Violation[];
};

/**
 * The groups kept out of the published table (fix proposal FP-9): their hosts follow the config in
 * `PRIVATE_CHAINS_FILE`, a test-side fixture generated from the same config.
 */
export const PRIVATE_GROUPS: ReadonlySet<string> = new Set(['devnet']);

export function inspectForgeStdChains(workspaceRoot: string): ForgeStdChainsInspection {
  const tablePath = join(workspaceRoot, FORGE_STD_CHAINS_FILE);
  const fixturePath = join(workspaceRoot, PRIVATE_CHAINS_FILE);
  const configPath = chainsConfigPath(workspaceRoot);
  const violations: Violation[] = [];
  const reporter =
    (file: string) =>
    (message: string): void => {
      violations.push({
        rule: RULE,
        packageKey: `./${file}`,
        message,
      });
    };
  const reportTable = reporter(FORGE_STD_CHAINS_FILE);
  const reportFixture = reporter(PRIVATE_CHAINS_FILE);

  if (!existsSync(tablePath)) {
    reportTable('the chain table is missing');
    return {
      checkedKeys: [],
      violations,
    };
  }
  if (!existsSync(configPath)) {
    reportTable(`${CHAINS_CONFIG_FILE} is missing, so the table has nothing to be compared with`);
    return {
      checkedKeys: [],
      violations,
    };
  }

  const config = JSON.parse(readFileSync(configPath, 'utf8')) as ChainsConfig;
  const networks = config.networks ?? {};
  const tableSource = readFileSync(tablePath, 'utf8');
  // The fixture imports its group constants, so it resolves them through the declarations of the files it imports.
  // The constants of PRIVATE_GROUPS are not public: the private groups file declares them.
  const privateGroupsPath = join(workspaceRoot, PRIVATE_GROUPS_FILE);
  const groupNames = new Map([
    ..._groupConstants(tableSource),
    ...(existsSync(privateGroupsPath) ? _groupConstants(readFileSync(privateGroupsPath, 'utf8')) : []),
  ]);
  const checkedKeys: string[] = [];

  const isPrivate = (group: string): boolean => PRIVATE_GROUPS.has(group);
  checkedKeys.push(
    ..._compareWithConfig({
      entries: parseChainTable(tableSource),
      networks,
      belongs: (group: string) => !isPrivate(group),
      file: 'table',
      report: reportTable,
    }),
  );

  const privateHosts = Object.entries(networks).some(
    ([group, network]: [string, ConfigNetwork]) => isPrivate(group) && Object.keys(network.hosts ?? {}).length > 0,
  );
  if (existsSync(fixturePath)) {
    const fixtureEntries = parseChainTable(readFileSync(fixturePath, 'utf8'), groupNames);
    checkedKeys.push(
      ..._compareWithConfig({
        entries: fixtureEntries,
        networks,
        belongs: isPrivate,
        file: 'fixture',
        report: reportFixture,
      }),
    );
  } else if (privateHosts) {
    reportFixture(
      `the fixture is missing, so the ${[...PRIVATE_GROUPS].join(', ')} hosts of ${CHAINS_CONFIG_FILE} have no entry`,
    );
  }

  return {
    checkedKeys: checkedKeys.sort(),
    violations,
  };
}

type CompareWithConfigParameters = {
  readonly entries: readonly TableEntry[];
  readonly networks: Readonly<Record<string, ConfigNetwork>>;
  readonly belongs: (group: string) => boolean;
  readonly file: 'table' | 'fixture';
  readonly report: (message: string) => void;
};

/**
 * Compares the entries of one file with the config, in both directions, for the groups `belongs` accepts. An entry
 * of a group the config describes but `belongs` refuses is reported: it sits in the wrong file. Returns the keys
 * (`group:chainId`) it compared.
 */
function _compareWithConfig(params: CompareWithConfigParameters): string[] {
  const { entries, networks, belongs, file, report } = params;

  const checkedKeys: string[] = [];
  const seen = new Map<string, number>();

  for (const entry of entries) {
    const network = networks[entry.group];
    if (network === undefined) continue; // `local`, or any group the config does not describe
    const key = `${entry.group}:${String(entry.chainId)}`;
    const where = `${entry.group} chain ${String(entry.chainId)} (line ${String(entry.line)})`;
    if (!belongs(entry.group)) {
      report(
        file === 'table'
          ? `${where}: ${entry.group} is kept out of the published table; its entries belong in ${PRIVATE_CHAINS_FILE}`
          : `${where}: ${entry.group} belongs in the published table, ${FORGE_STD_CHAINS_FILE}`,
      );
      continue;
    }
    const first = seen.get(key);
    if (first !== undefined) {
      report(`${where}: a second entry for this chain; the first is at line ${String(first)}`);
      continue;
    }
    seen.set(key, entry.line);
    checkedKeys.push(key);

    const host = Object.entries(network.hosts ?? {}).find(
      ([, value]: [
        string,
        {
          readonly id?: number;
          readonly contracts?: ConfigContracts;
        },
      ]) => value.id === entry.chainId,
    );
    if (host === undefined) {
      report(`${where}: ${CHAINS_CONFIG_FILE} has no ${entry.group} host with this chain ID`);
      continue;
    }
    const [alias, hostConfig] = host;
    const expected = new Map<string, string>([
      ...HOST_FIELDS.map((field: string) => [field, hostConfig.contracts?.[field]?.address ?? ZERO] as const),
      ...GATEWAY_FIELDS.map((field: string) => [field, network.gateway?.contracts?.[field]?.address ?? ZERO] as const),
    ]);
    for (const [field, want] of expected) {
      const have = entry.fields.get(field);
      if (have === undefined) report(`${where}: no \`${field}\` field to compare with ${want}`);
      else if (have.toLowerCase() !== want.toLowerCase()) {
        report(`${where} ${alias}: \`${field}\` is ${have}, but ${CHAINS_CONFIG_FILE} has ${want}`);
      }
    }
    const relayer = entry.fields.get('relayerUrl');
    if (network.relayerUrl !== undefined && relayer !== network.relayerUrl) {
      report(
        `${where} ${alias}: \`relayerUrl\` is ${relayer ?? 'missing'}, but ${CHAINS_CONFIG_FILE} has ${network.relayerUrl}`,
      );
    }
  }

  // The other direction: a host chain the config lists and the file lacks.
  for (const [group, network] of Object.entries(networks)) {
    if (!belongs(group)) continue;
    for (const [alias, host] of Object.entries(network.hosts ?? {})) {
      if (host.id !== undefined && !seen.has(`${group}:${String(host.id)}`)) {
        report(
          `${CHAINS_CONFIG_FILE} lists ${group} host ${alias} (chain ${String(host.id)}), and the ${file} has no entry for it`,
        );
      }
    }
  }
  return checkedKeys;
}

/**
 * The `string constant FHEVM_*_GROUP = "<name>"` declarations of a source, constant name to group name.
 */
function _groupConstants(source: string): ReadonlyMap<string, string> {
  return new Map(
    [...source.matchAll(/string constant (\w+)\s*=\s*"([^"]*)"/g)].map((match: RegExpExecArray) => [
      match[1] ?? '',
      match[2] ?? '',
    ]),
  );
}

/**
 * Every `FhevmChainData({ ... })` literal of the table. The group is resolved through the file's own
 * `string constant FHEVM_*_GROUP = "<name>"` declarations, or through `inherited` for a file that imports
 * them; an address field keeps its literal text, or
 * `address(0)`; a string field keeps its value without the quotes.
 */
export function parseChainTable(
  source: string,
  inherited: ReadonlyMap<string, string> = new Map(),
): readonly TableEntry[] {
  const groups = new Map([...inherited, ..._groupConstants(source)]);
  const entries: TableEntry[] = [];
  for (const literal of source.matchAll(/FhevmChainData\(\{([\s\S]*?)\}\)/g)) {
    const body = literal[1] ?? '';
    const fields = new Map<string, string>();
    for (const field of body.matchAll(/(\w+):\s*("([^"]*)"|0x[0-9a-fA-F]{40}|address\(0\)|[\w.]+)/g)) {
      fields.set(field[1] ?? '', field[3] ?? field[2] ?? '');
    }
    const groupConstant = fields.get('fhevmGroup') ?? '';
    const chainId = Number(fields.get('chainId'));
    if (!Number.isInteger(chainId)) continue; // a template literal whose chain ID is not a number literal
    entries.push({
      group: groups.get(groupConstant) ?? groupConstant,
      chainId,
      line: source.slice(0, literal.index).split('\n').length,
      fields,
    });
  }
  return entries;
}
