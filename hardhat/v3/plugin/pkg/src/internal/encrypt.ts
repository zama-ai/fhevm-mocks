// Encryption over the SDK client, one value per input proof. To encrypt several values under ONE proof,
// a user calls `encryptValues` on the SDK client.

import type { Address, Hex } from 'viem';
import type { FhevmClient } from '../types.js';
import type { FhevmType } from '../types-p.js';
import type { ClearValue } from './fhevmValue.js';
import { HardhatPluginError } from 'hardhat/plugins';
import { isAddress } from 'viem';
import { PLUGIN_ID } from './constants.js';
import { fhevmTypeToSdkType } from './fheType.js';
import { assertValueFitsType } from './fhevmValue.js';

function _assertAddress(method: string, name: string, value: string): void {
  if (isAddress(value)) return;
  throw new HardhatPluginError(
    PLUGIN_ID,
    `${method}: the '${name}' argument is not a valid address. Got '${value}' instead.`,
  );
}

export async function encryptOne(
  client: FhevmClient,
  method: string,
  fhevmType: FhevmType,
  value: ClearValue,
  contractAddress: Address,
  userAddress: Address,
): Promise<{
  handle: Hex;
  inputProof: Hex;
}> {
  _assertAddress(method, 'contractAddress', contractAddress);
  _assertAddress(method, 'userAddress', userAddress);
  assertValueFitsType(method, fhevmType, value);
  const res = await client.encryptValue({
    value: {
      type: fhevmTypeToSdkType(fhevmType),
      value,
    },
    contractAddress,
    userAddress,
  });
  return {
    handle: res.encryptedValue,
    inputProof: res.inputProof,
  };
}
