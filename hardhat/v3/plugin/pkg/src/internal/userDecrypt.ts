// One user decryption, end to end: a fresh transport key pair, a decryption permit the user signs (naming
// the delegator when decrypting on another account's behalf), one `decryptValues` call.
// The SDK's viem adapter signs through anything with a viem-style `signTypedData`,
// so a user is a wallet client that carries its account or a local account.

import type { Address, Hex, LocalAccount, TypedDataDefinition } from 'viem';
import type { FhevmClient } from '../types.js';
import type { FhevmUser, FhevmUserDecryptOptions, TypedValueLike } from '../types-p.js';
import { HardhatPluginError } from 'hardhat/plugins';
import { PLUGIN_ID } from './constants.js';
import { assertHandleIsInitialized } from './fhevmHandle.js';
import { PERMIT_START_MARGIN_SECONDS, timestampNow } from './time.js';
import { isAddress } from 'viem';

const DEFAULT_DURATION_DAYS = 365;
const SECONDS_PER_DAY = 24 * 60 * 60;

type ResolvedUser = {
  readonly address: Address;
  readonly signer: unknown;
};

export type UserDecryptOneParameters = {
  readonly client: FhevmClient;
  readonly method: string;
  readonly handle: Hex;
  readonly contractAddress: Address;
  readonly user: FhevmUser;
  readonly options: FhevmUserDecryptOptions | undefined;
};

export async function userDecryptOne(params: UserDecryptOneParameters): Promise<TypedValueLike> {
  const { client, method, handle, contractAddress, user, options } = params;

  assertHandleIsInitialized(handle);
  if (!isAddress(contractAddress)) {
    throw new HardhatPluginError(
      PLUGIN_ID,
      `${method}: the 'contractAddress' argument is not a valid address. Got '${contractAddress}' instead.`,
    );
  }

  const { address, signer } = _resolveUser(method, user);

  const delegatorAddress = options?.delegatorAddress;
  if (delegatorAddress !== undefined && !isAddress(delegatorAddress)) {
    throw new HardhatPluginError(
      PLUGIN_ID,
      `${method}: the 'delegatorAddress' option is not a valid address. Got '${delegatorAddress}' instead.`,
    );
  }

  const transportKeyPair = await client.generateTransportKeyPair();
  const startTimestamp = Number(options?.validity?.startTimestamp ?? timestampNow() - PERMIT_START_MARGIN_SECONDS);
  const durationDays = Number(options?.validity?.durationDays ?? DEFAULT_DURATION_DAYS);

  const signedPermit = await client.signLegacyDecryptionPermit({
    contractAddresses: [contractAddress],
    startTimestamp,
    // The plugin measures validity in days; the SDK takes seconds.
    durationSeconds: durationDays * SECONDS_PER_DAY,
    signerAddress: address,
    signer,
    delegatorAddress,
    transportKeyPair,
  });

  const values = await client.decryptValues({
    encryptedValues: [handle],
    contractAddress,
    transportKeyPair,
    signedPermit,
  });

  const value = values[0];
  if (value === undefined) {
    throw new HardhatPluginError(PLUGIN_ID, `${method}: failed to decrypt handle '${handle}' for user ${address}.`);
  }

  return value;
}

/**
 * A local account signs by itself; a wallet client signs for the account it was created with — one
 * without an account cannot say who the permit is for, so it is refused here rather than by the node.
 */
function _isLocalAccount(user: FhevmUser): user is LocalAccount {
  return !('account' in user);
}

function _resolveUser(method: string, user: FhevmUser): ResolvedUser {
  if (_isLocalAccount(user)) {
    return {
      address: user.address,
      signer: {
        signTypedData: (data: TypedDataDefinition) => user.signTypedData(data),
      },
    };
  }

  if (user.account === undefined) {
    throw new HardhatPluginError(
      PLUGIN_ID,
      `${method}: the wallet client carries no account; create it with an 'account' so the plugin knows who signs the decryption permit.`,
    );
  }

  return {
    address: user.account.address,
    signer: user,
  };
}
