// Public decryption of one value over the SDK client, and the typed variants that coerce a decrypted
// value and fail by handle when the type does not match.

import type { Address, Hex } from 'viem';
import type { FhevmClient } from '../types.js';
import type { TypedValueLike } from '../types-p.js';
import { HardhatPluginError } from 'hardhat/plugins';
import { isAddress } from 'viem';
import { PLUGIN_ID } from './constants.js';
import { assertHandleIsInitialized } from './fhevmHandle.js';

type ClearValue = bigint | boolean | Address;

export async function publicDecryptOne(client: FhevmClient, handle: Hex): Promise<TypedValueLike> {
  assertHandleIsInitialized(handle);
  return client.decryptPublicValue({ encryptedValue: handle });
}

function _clearValue(value: TypedValueLike | undefined): ClearValue {
  if (value === undefined) throw new HardhatPluginError(PLUGIN_ID, `Missing decrypted value in the response.`);
  const v = value.value;
  if (typeof v === 'bigint' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return BigInt(v);
  if (typeof v === 'string' && isAddress(v)) return v;
  throw new HardhatPluginError(PLUGIN_ID, `Unexpected decrypted value type '${typeof v}'.`);
}

export function asBoolean(value: TypedValueLike, handle: Hex): boolean {
  const v = _clearValue(value);
  if (typeof v === 'boolean') return v;
  throw _unexpected({
    kind: 'ebool',
    handle,
    expected: 'a boolean',
    got: typeof v,
  });
}

export function asBigInt(value: TypedValueLike, handle: Hex): bigint {
  const v = _clearValue(value);
  if (typeof v === 'bigint') return v;
  throw _unexpected({
    kind: 'euint',
    handle,
    expected: 'a bigint',
    got: typeof v,
  });
}

export function asAddress(value: TypedValueLike, handle: Hex): Address {
  const v = _clearValue(value);
  if (typeof v === 'string') return v;
  throw _unexpected({
    kind: 'eaddress',
    handle,
    expected: 'an address',
    got: typeof v,
  });
}

type UnexpectedParameters = {
  readonly kind: string;
  readonly handle: Hex;
  readonly expected: string;
  readonly got: string;
};

function _unexpected(params: UnexpectedParameters): HardhatPluginError {
  const { kind, handle, expected, got } = params;
  return new HardhatPluginError(
    PLUGIN_ID,
    `Unexpected type for decrypted value of ${kind} handle '${handle}': expected ${expected}, but got '${got}' instead.`,
  );
}
