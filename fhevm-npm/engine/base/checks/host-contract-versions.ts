import type { Violation } from '../diagnostics.ts';
import type { JsonRpc } from '../json-rpc.ts';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { JsonRpcRevertError, blockTag, decodeString, hexToNumber } from '../json-rpc.ts';
import { isPlainObject } from '../test-engine/json.ts';
import { errorMessage } from '../test-engine/utils.ts';

/** The generation family whose current generation vendors the host contracts. */
export const HOST_CONTRACTS_FAMILY = 'host-contracts-cleartext';

/** Where a generation holds the vendored host contracts, relative to its directory. */
export const VENDORED_CONTRACTS_DIRECTORY = join('pkg', 'src', 'contracts');

/** `cast sig "getVersion()"`. */
const GET_VERSION_SELECTOR = '0x0d8e6e2c';

/** Fallback list of live host chains when no chains config is supplied; prefer `liveHostsFromConfig(workspaceRoot)`. */
export const LIVE_HOSTS: readonly string[] = [
  'mainnet.ethereum',
  'mainnet.bsc',
  'testnet.ethereum_sepolia',
  'testnet.bsc_testnet',
];

/**
 * Derives every `<group>.<host>` entry under `networks.mainnet.hosts` and `networks.testnet.hosts`
 * from `fhevm-chains.config.json` (LIVER-05, LIVEI-05).
 */
export function liveHostsFromConfig(workspaceRoot: string): readonly string[] {
  const path = join(workspaceRoot, 'fhevm-chains.config.json');
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!isPlainObject(parsed) || !isPlainObject(parsed['networks'])) {
    throw new Error('fhevm-chains.config.json has no networks object');
  }
  const networks = parsed['networks'];
  const hosts: string[] = [];
  for (const group of ['mainnet', 'testnet'] as const) {
    const net = networks[group];
    if (!isPlainObject(net) || !isPlainObject(net['hosts'])) continue;
    for (const host of Object.keys(net['hosts']).sort()) {
      hosts.push(`${group}.${host}`);
    }
  }
  return hosts;
}

/** The version a vendored contract declares, and the file that declares it. */
export type VendoredVersion = {
  /** The string `getVersion()` returns, e.g. `ACL v0.5.0`. */
  readonly version: string;
  /** The declaring file, relative to the workspace root. */
  readonly sourcePath: string;
};

/** The four constants a versioned contract declares. The same scan as `readContractVersions` of common/. */
const CONTRACT_NAME_RE = /CONTRACT_NAME\s*=\s*"([^"]+)"/;
const MAJOR_RE = /MAJOR_VERSION\s*=\s*(\d+)/;
const MINOR_RE = /MINOR_VERSION\s*=\s*(\d+)/;
const PATCH_RE = /PATCH_VERSION\s*=\s*(\d+)/;

type ReadVendoredVersionsInput = {
  readonly workspaceRoot: string;
  /** The vendored contracts directory, absolute. */
  readonly directory: string;
};

/**
 * The version of every vendored contract that declares one, by its key in fhevm-chains.config.json (`ACL` → `acl`,
 * `HCULimit` → `hcuLimit`). Throws when the scan finds nothing, when a contract declares `CONTRACT_NAME` without all
 * three version constants, or when two files give one contract two versions: an expected version that cannot be
 * read must not let the check pass.
 */
export function readVendoredVersions(input: ReadVendoredVersionsInput): ReadonlyMap<string, VendoredVersion> {
  const versions = new Map<string, VendoredVersion>();

  for (const path of solFilesUnder(input.directory)) {
    const source = readFileSync(path, 'utf8');
    const name = CONTRACT_NAME_RE.exec(source)?.[1];

    if (name === undefined) continue;

    const sourcePath = relative(input.workspaceRoot, path);
    const major = MAJOR_RE.exec(source)?.[1];
    const minor = MINOR_RE.exec(source)?.[1];
    const patch = PATCH_RE.exec(source)?.[1];

    if (major === undefined || minor === undefined || patch === undefined) {
      throw new Error(`${sourcePath} declares CONTRACT_NAME = "${name}" but not all of MAJOR/MINOR/PATCH_VERSION`);
    }

    const version = `${name} v${major}.${minor}.${patch}`;
    const key = contractKeyOf(name);
    const existing = versions.get(key);

    if (existing !== undefined && existing.version !== version) {
      throw new Error(
        `${existing.sourcePath} says "${existing.version}" and ${sourcePath} says "${version}" for ${key}`,
      );
    }

    versions.set(key, {
      version,
      sourcePath,
    });
  }

  if (versions.size === 0) {
    throw new Error(
      `no versioned contract under ${relative(input.workspaceRoot, input.directory)}: nothing to check against`,
    );
  }

  return versions;
}

/**
 * A reported contract name as a contract key of fhevm-chains.config.json: a leading acronym run stays together.
 *
 * @example
 * contractKeyOf('KMSVerifier'); // 'kmsVerifier'
 * contractKeyOf('FHEVMExecutor'); // 'fhevmExecutor'
 */
export function contractKeyOf(name: string): string {
  const run = /^([A-Z]+)(?=[A-Z][a-z]|$)/.exec(name)?.[1];

  if (run !== undefined) return run.toLowerCase() + name.slice(run.length);

  return name.charAt(0).toLowerCase() + name.slice(1);
}

function solFilesUnder(directory: string): readonly string[] {
  return readdirSync(directory).flatMap((entry: string) => {
    const path = join(directory, entry);

    if (statSync(path).isDirectory()) return solFilesUnder(path);

    return entry.endsWith('.sol') ? [path] : [];
  });
}

////////////////////////////////////////////////////////////////////////////////
// The check
////////////////////////////////////////////////////////////////////////////////

export type InspectHostContractVersionsInput = {
  /** The hosts to check, as `<group>.<host>` of fhevm-chains.config.json. */
  readonly hosts: readonly string[];
  /** The parsed fhevm-chains.config.json, which gives the chain id and the address of each contract. */
  readonly chainsConfig: unknown;
  /** The version each vendored contract declares, by contract key. */
  readonly vendored: ReadonlyMap<string, VendoredVersion>;
  /** The RPC URL of a chain id, or undefined when none is set. */
  readonly rpcUrlOf: (chainId: number) => string | undefined;
  /**
   * The name of the variable that holds the RPC URL of a chain id, for the message when it is not set, or undefined
   * when the test engine knows no such variable.
   */
  readonly rpcVariableOf: (chainId: number) => string | undefined;
  readonly rpc: JsonRpc;
};

export type HostContractVersionsInspection = {
  readonly checkedKeys: readonly string[];
  /** One line per version that matches, for detailed output. */
  readonly proofs: readonly string[];
  readonly violations: readonly Violation[];
};

/**
 * Checks, for each host, that every host contract fhevm-chains.config.json gives it answers `getVersion()` on the
 * live chain with exactly the version its vendored source declares:
 *
 * - A contract of the host with no vendored version fails: nothing says what it should be.
 * - A vendored contract that the host does not have is not checked there: fhevm-chains.config.json decides what a
 *   host has, as for KMSGeneration, which the BNB chains do not carry.
 * - The RPC serves the chain id of the host, and every contract is read at one block taken once per chain, so that
 *   an upgrade landing during the check cannot mix two states.
 *
 * A host whose RPC URL is not set, or whose RPC cannot answer, is a violation: nothing is checked, so nothing passes.
 */
export async function inspectHostContractVersions(
  input: InspectHostContractVersionsInput,
): Promise<HostContractVersionsInspection> {
  const proofs: string[] = [];
  const violations: Violation[] = [];

  for (const key of input.hosts) {
    const violation = (message: string): Violation => ({
      rule: 'NR-114',
      packageKey: keyOf(key),
      message,
    });
    const host = hostOf({
      key,
      chainsConfig: input.chainsConfig,
    });

    if (typeof host === 'string') {
      violations.push(violation(host));
      continue;
    }

    const unversioned = [...host.addresses.keys()].filter((name: string) => !input.vendored.has(name));

    if (unversioned.length > 0) {
      violations.push(
        ...unversioned.map((name: string) =>
          violation(
            `fhevm-chains.config.json gives ${key} the contract ${name}, and no vendored contract declares its ` +
              'version: nothing says what it should be',
          ),
        ),
      );
      continue;
    }

    const url = input.rpcUrlOf(host.chainId);

    if (url === undefined) {
      violations.push(
        violation(
          missingRpcMessage({
            chainId: host.chainId,
            variable: input.rpcVariableOf(host.chainId),
          }),
        ),
      );
      continue;
    }

    if (!URL.canParse(url)) {
      const variable = input.rpcVariableOf(host.chainId) ?? 'the RPC URL';

      // The value is not printed: an RPC URL often holds an API key.
      violations.push(violation(`${variable} is not a valid URL: nothing is checked`));
      continue;
    }

    try {
      const found = await readVersions({
        host,
        vendored: input.vendored,
        url,
        rpc: input.rpc,
      });

      proofs.push(...found.proofs.map((line: string) => `${key}: ${line}`));
      violations.push(...found.problems.map(violation));
    } catch (error) {
      violations.push(violation(`the RPC of chain ${String(host.chainId)} failed: ${errorMessage(error)}`));
    }
  }

  return {
    checkedKeys: input.hosts.map(keyOf),
    proofs,
    violations,
  };
}

function keyOf(key: string): string {
  return `./fhevm-chains.config.json#${key}`;
}

type MissingRpcMessageInput = {
  readonly chainId: number;
  readonly variable: string | undefined;
};

function missingRpcMessage(input: MissingRpcMessageInput): string {
  if (input.variable === undefined) {
    return (
      `the test engine knows no RPC URL variable for chain ${String(input.chainId)}: add one to ` +
      'RPC_VARIABLE_OF_CHAIN_ID in fhevm-npm/base/test-engine/live-chains.ts. Nothing is checked'
    );
  }

  return `${input.variable} is not set: nothing is checked`;
}

////////////////////////////////////////////////////////////////////////////////
// fhevm-chains.config.json
////////////////////////////////////////////////////////////////////////////////

type Host = {
  readonly chainId: number;
  /** The address of each contract of the host, by contract key, in file order. */
  readonly addresses: ReadonlyMap<string, string>;
};

type HostOfInput = {
  readonly key: string;
  readonly chainsConfig: unknown;
};

/** The chain id and the contract addresses of a host of fhevm-chains.config.json, or the reason there are none. */
function hostOf(input: HostOfInput): Host | string {
  const [group = '', name = ''] = input.key.split('.');
  const networks = isPlainObject(input.chainsConfig) ? input.chainsConfig.networks : undefined;
  const network = isPlainObject(networks) ? networks[group] : undefined;
  const hosts = isPlainObject(network) ? network.hosts : undefined;
  const host = isPlainObject(hosts) ? hosts[name] : undefined;

  if (!isPlainObject(host)) return `fhevm-chains.config.json has no host ${name} in the group ${group}`;

  if (typeof host.id !== 'number') return `fhevm-chains.config.json gives ${input.key} no chain id`;

  const contracts = isPlainObject(host.contracts) ? host.contracts : {};
  const addresses = new Map<string, string>();

  for (const [contract, entry] of Object.entries(contracts)) {
    const address = isPlainObject(entry) ? entry.address : undefined;

    if (typeof address !== 'string') return `fhevm-chains.config.json gives ${input.key}.${contract} no address`;

    addresses.set(contract, address);
  }

  if (addresses.size === 0) return `fhevm-chains.config.json gives ${input.key} no contract`;

  return {
    chainId: host.id,
    addresses,
  };
}

////////////////////////////////////////////////////////////////////////////////
// The live chain
////////////////////////////////////////////////////////////////////////////////

type ReadVersionsInput = {
  readonly host: Host;
  readonly vendored: ReadonlyMap<string, VendoredVersion>;
  readonly url: string;
  readonly rpc: JsonRpc;
};

type ReadVersionsResult = {
  readonly proofs: readonly string[];
  readonly problems: readonly string[];
};

async function readVersions(input: ReadVersionsInput): Promise<ReadVersionsResult> {
  const { host } = input;
  const chainId = hexToNumber(
    await input.rpc({
      url: input.url,
      method: 'eth_chainId',
      params: [],
    }),
  );

  if (chainId !== host.chainId) {
    return {
      proofs: [],
      problems: [`the RPC serves chain ${String(chainId)}, not chain ${String(host.chainId)}`],
    };
  }

  const block = hexToNumber(
    await input.rpc({
      url: input.url,
      method: 'eth_blockNumber',
      params: [],
    }),
  );
  const proofs: string[] = [];
  const problems: string[] = [];

  for (const [name, address] of host.addresses) {
    // hostOf's caller has already failed every contract without a vendored version.
    const expected = input.vendored.get(name);

    if (expected === undefined) continue;

    const answer = await getVersion({
      url: input.url,
      rpc: input.rpc,
      address,
      block,
    });
    const where = `${name} (${address}) at block ${String(block)}`;
    const wanted = `${JSON.stringify(expected.version)} (${expected.sourcePath})`;

    if (answer.kind === 'reverts') {
      problems.push(`${where}: getVersion() reverts, the vendored version is ${wanted}`);
    } else if (answer.kind === 'nothing') {
      problems.push(`${where}: getVersion() answers nothing (no code?), the vendored version is ${wanted}`);
    } else if (answer.version !== expected.version) {
      problems.push(
        `${where}: getVersion() is ${JSON.stringify(answer.version)}, the vendored version is ${wanted}. The chain ` +
          'and the vendored contracts disagree: either the chain was upgraded, or the vendored release moved',
      );
    } else {
      proofs.push(`${name} is ${JSON.stringify(expected.version)} at block ${String(block)}`);
    }
  }

  return {
    proofs,
    problems,
  };
}

type GetVersionInput = {
  readonly url: string;
  readonly rpc: JsonRpc;
  readonly address: string;
  readonly block: number;
};

type GetVersionAnswer =
  { readonly kind: 'version'; readonly version: string } | { readonly kind: 'reverts' } | { readonly kind: 'nothing' };

/**
 * One `eth_call` of `getVersion()` at the block. A revert, or an empty answer, is a wrong contract, not an RPC
 * failure: the caller reports it as a problem of the contract.
 */
async function getVersion(input: GetVersionInput): Promise<GetVersionAnswer> {
  let data: unknown;

  try {
    data = await input.rpc({
      url: input.url,
      method: 'eth_call',
      params: [
        {
          to: input.address,
          data: GET_VERSION_SELECTOR,
        },
        blockTag(input.block),
      ],
    });
  } catch (error) {
    if (error instanceof JsonRpcRevertError) return { kind: 'reverts' };

    throw error;
  }

  if (data === '0x') return { kind: 'nothing' };

  return {
    kind: 'version',
    version: decodeString(data),
  };
}
