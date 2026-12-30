// The per-connection fhevm object — hardhat 3 scopes networks to CONNECTIONS, so fhevm state lives on
// each one (v2 had a per-process singleton). It implements the public surface in ../types.ts over the
// SDK client and the contracts repository of a development connection; on any other network the
// members that need them fail by name.
import type { Abi, Hex } from 'viem';
import type {
  FhevmClient,
  FhevmClientHelpers,
  CoprocessorConfig,
  FhevmTransactionHCUInfo,
  FhevmTypeName,
  FhevmNetworkInfo,
  FhevmCleartextDB,
  HardhatFhevmRuntimeEnvironment,
} from '../types.js';
import type { FhevmContractsRepository } from './contracts.js';
import type { Eip1193Provider } from './FhevmClientHelpers.js';
import type { LogOutput } from './log.js';
import type {
  CoprocessorEvent,
  FhevmAddressLike,
  FhevmContractError,
  FhevmContractName,
  FhevmErrorInterface,
  FhevmLog,
} from '../types-p.js';
import { HardhatPluginError } from 'hardhat/plugins';
import { PLUGIN_ID } from './constants.js';
import { assertCoprocessorInitialized, readCoprocessorConfig, resolveAddress } from './coprocessorConfig.js';
import { parseCoprocessorEvents } from './events.js';
import { FhevmCleartextDBImpl } from './FhevmCleartextDB.js';
import { FhevmClientHelpersImpl } from './FhevmClientHelpers.js';
import { createErrorInterface } from './errors/interface.js';
import { parseFhevmHandle } from './fhevmHandle.js';
import { computeTransactionHCU } from './hcu/hcu.js';
import { parseFhevmError } from './errors/parse.js';
import { logBox } from './log.js';
import { isCleartextNetwork, isDevelopmentNetwork } from './network.js';

////////////////////////////////////////////////////////////////////////////////
// class FhevmRuntimeEnvironmentImpl
////////////////////////////////////////////////////////////////////////////////

class FhevmRuntimeEnvironmentImpl implements HardhatFhevmRuntimeEnvironment {
  readonly network: FhevmNetworkInfo;
  readonly isCleartext: boolean;
  readonly isDevelopment: boolean;
  readonly #client: FhevmClient | undefined;
  readonly #clientHelpers: FhevmClientHelpers;
  readonly #cleartextDb: FhevmCleartextDB;
  readonly #repository: FhevmContractsRepository | undefined;

  constructor(params: CreateFhevmConnectionParameters) {
    const { network, client, repository, provider } = params;
    this.network = network;
    this.isCleartext = isCleartextNetwork(network);
    this.isDevelopment = isDevelopmentNetwork(network);
    this.#repository = repository;
    this.#client = client;
    // `() => this.client` and not `client`: on a network without one, `fhevm.helpers` stays reachable
    // and only the call that needs a client throws.
    this.#clientHelpers = new FhevmClientHelpersImpl(() => this.client, provider);
    // The RAW repository, not `#contracts`: `cleartextDb` reports a missing stack in its own words.
    this.#cleartextDb = new FhevmCleartextDBImpl(() => this.#repository, network);
  }

  get #contracts(): FhevmContractsRepository {
    if (this.#repository !== undefined) return this.#repository;
    const { networkName, chainId } = this.network;
    throw new HardhatPluginError(
      PLUGIN_ID,
      `The FHEVM contracts are not available on '${networkName}' (chainId ${String(chainId)}): only development networks are supported yet.`,
    );
  }

  public get isMock(): boolean {
    return this.isCleartext;
  }

  /**
   * The fixed-width encryption shorthands, kept off this object so the client API stays distinct.
   */
  public get helpers(): FhevmClientHelpers {
    return this.#clientHelpers;
  }

  /**
   * Reads straight out of `CleartextDB`, bypassing the ACL: test tooling, cleartext networks only.
   */
  public get cleartextDb(): FhevmCleartextDB {
    return this.#cleartextDb;
  }

  public get client(): FhevmClient {
    if (this.#client !== undefined) return this.#client;
    const { networkName, chainId } = this.network;
    throw new HardhatPluginError(
      PLUGIN_ID,
      `fhevm.client is not available on '${networkName}' (chainId ${String(chainId)}): only development networks are supported yet.`,
    );
  }

  public typeof(handleBytes32: Hex): FhevmTypeName {
    return parseFhevmHandle(handleBytes32).typeName;
  }

  // eslint-disable-next-line fhevm-devex/no-null-type
  public parseCoprocessorEvents(logs: readonly FhevmLog[] | null | undefined): CoprocessorEvent[] {
    return parseCoprocessorEvents(this.#contracts.fhevmExecutor, logs);
  }

  public computeTransactionHCU(txHash: string): Promise<FhevmTransactionHCUInfo> {
    return computeTransactionHCU(this.#contracts.fhevmExecutor, this.#contracts.client, txHash);
  }

  public assertCoprocessorInitialized(contract: FhevmAddressLike, contractName?: string): Promise<void> {
    return assertCoprocessorInitialized({
      repository: this.#contracts,
      contract,
      contractName,
    });
  }

  public async getCoprocessorConfig(contract: FhevmAddressLike): Promise<CoprocessorConfig> {
    return readCoprocessorConfig(this.#contracts.client, await resolveAddress(contract));
  }

  public revertedWithCustomErrorArgs(
    contractName: FhevmContractName,
    customErrorName: string,
  ): [
    {
      abi: Abi;
      interface: FhevmErrorInterface;
    },
    string,
  ] {
    const wrapper = this.#contracts.getContractFromName(contractName);
    if (wrapper === undefined) {
      throw new HardhatPluginError(PLUGIN_ID, `Unknown FHEVM contract '${contractName}' on this network.`);
    }
    const errorInterface = createErrorInterface(wrapper);
    if (errorInterface.getError(customErrorName) === null) {
      throw new HardhatPluginError(
        PLUGIN_ID,
        `FHEVM contract '${contractName}' declares no custom error '${customErrorName}'.`,
      );
    }
    return [
      {
        abi: wrapper.abi,
        interface: errorInterface,
      },
      customErrorName,
    ];
  }

  public async tryParseFhevmError(
    e: unknown,
    options?: { readonly out?: LogOutput },
  ): Promise<FhevmContractError | undefined> {
    const error = await parseFhevmError(this.#contracts, e);
    if (error !== undefined && options?.out !== undefined)
      logBox(`${error.name} error`, error.longMessage, options.out);
    return error;
  }
}

////////////////////////////////////////////////////////////////////////////////
// createFhevmConnection
////////////////////////////////////////////////////////////////////////////////

export type CreateFhevmConnectionParameters = {
  readonly network: FhevmNetworkInfo;
  readonly client: FhevmClient | undefined;
  readonly repository: FhevmContractsRepository | undefined;
  readonly provider: Eip1193Provider;
};

export function createFhevmConnection(params: CreateFhevmConnectionParameters): HardhatFhevmRuntimeEnvironment {
  return Object.freeze(new FhevmRuntimeEnvironmentImpl(params));
}
