import type { Address, Hex } from 'viem';
import type { FhevmCheckSignaturesArgs, FhevmClient, FhevmClientHelpers, FhevmDecryptOptions } from '../types.js';
import type { FhevmUser, FhevmUserDecryptOptions, TypedValueLike } from '../types-p.js';
import { createWalletClient, custom, isAddress } from 'viem';
import { FhevmType } from '../types-p.js';
import { HardhatPluginError } from 'hardhat/plugins';
import { PLUGIN_ID } from './constants.js';
import { asAddress, asBigInt, asBoolean, publicDecryptOne } from './decrypt.js';
import { encryptOne } from './encrypt.js';
import { userDecryptOne } from './userDecrypt.js';
import { assertDecryptedFitsType, decryptedToNumber } from './fhevmValue.js';
import { assertHandleChainId, assertHandleIsInitialized, parseFhevmHandle } from './fhevmHandle.js';

////////////////////////////////////////////////////////////////////////////////

/**
 * Local and unexported on purpose: the public interface spells these out inline, so that this type
 * is not one more name in the plugin's API.
 */
type EncryptArgs<TValue> = {
  readonly value: TValue;
  readonly contractAddress: string;
  readonly userAddress: string;
};

/**
 * The `handle` that the helper `method` reads, and the type it must carry.
 */
type HandleArgs = {
  readonly method: string;
  readonly expected: FhevmType;
  readonly handle: Hex;
};

/**
 * The EIP-1193 provider of the connection this `fhevm` belongs to. User decryption needs a SIGNER,
 * not just an address: the permit is EIP-712 signed. On a development node the node itself holds the
 * keys, so an address plus this provider is enough to build one.
 */
export type Eip1193Provider = {
  request(args: { readonly method: string; readonly params?: unknown }): Promise<unknown>;
};

////////////////////////////////////////////////////////////////////////////////
// class FhevmClientHelpersImpl
////////////////////////////////////////////////////////////////////////////////

export class FhevmClientHelpersImpl implements FhevmClientHelpers {
  readonly #getClient: () => FhevmClient;
  readonly #provider: Eip1193Provider;

  constructor(getClient: () => FhevmClient, provider: Eip1193Provider) {
    // The client is fetched per call, never captured: on a network without one, `fhevm.helpers` is still
    // reachable and only the call throws.
    this.#getClient = getClient;
    this.#provider = provider;
  }

  /**
   * Turns `userAddress` into something that can sign the decryption permit. The node owns the key, so
   * the wallet client just forwards `eth_signTypedData_v4` down the connection's provider.
   */
  #signerFor(method: string, userAddress: string): FhevmUser {
    if (!isAddress(userAddress)) {
      throw new HardhatPluginError(
        PLUGIN_ID,
        `fhevm.helpers.${method}: the 'userAddress' argument is not a valid address. Got '${userAddress}' instead.`,
      );
    }
    return createWalletClient({
      account: userAddress,
      transport: custom(this.#provider),
    });
  }

  /**
   * One user decryption: check the handle really carries `expected`, then read it as `userAddress`.
   */
  async #decryptUser(
    method: string,
    expected: FhevmType,
    args: {
      readonly handle: Hex;
      readonly contractAddress: string;
      readonly userAddress: string;
      readonly options?: FhevmDecryptOptions | undefined;
    },
  ): Promise<TypedValueLike> {
    this.#assertHandleIs({
      method,
      expected,
      handle: args.handle,
    });
    return userDecryptOne({
      client: this.#getClient(),
      method: `fhevm.helpers.${method}`,
      handle: args.handle,
      contractAddress: args.contractAddress as Address,
      user: this.#signerFor(method, args.userAddress),
      options: args.options as FhevmUserDecryptOptions | undefined,
    });
  }

  //////////////////////////////////////////////////////////////////////////////
  // Encrypt Single Value
  //////////////////////////////////////////////////////////////////////////////

  public async encryptBool(args: EncryptArgs<boolean>): Promise<{
    externalEbool: Hex;
    inputProof: Hex;
  }> {
    const { handle, inputProof } = await this.#encryptOne('encryptBool', FhevmType.ebool, args);
    return {
      externalEbool: handle,
      inputProof,
    };
  }

  public async encryptUint8(args: EncryptArgs<number | bigint>): Promise<{
    externalEuint8: Hex;
    inputProof: Hex;
  }> {
    const { handle, inputProof } = await this.#encryptOne('encryptUint8', FhevmType.euint8, args);
    return {
      externalEuint8: handle,
      inputProof,
    };
  }

  public async encryptUint16(args: EncryptArgs<number | bigint>): Promise<{
    externalEuint16: Hex;
    inputProof: Hex;
  }> {
    const { handle, inputProof } = await this.#encryptOne('encryptUint16', FhevmType.euint16, args);
    return {
      externalEuint16: handle,
      inputProof,
    };
  }

  public async encryptUint32(args: EncryptArgs<number | bigint>): Promise<{
    externalEuint32: Hex;
    inputProof: Hex;
  }> {
    const { handle, inputProof } = await this.#encryptOne('encryptUint32', FhevmType.euint32, args);
    return {
      externalEuint32: handle,
      inputProof,
    };
  }

  public async encryptUint64(args: EncryptArgs<number | bigint>): Promise<{
    externalEuint64: Hex;
    inputProof: Hex;
  }> {
    const { handle, inputProof } = await this.#encryptOne('encryptUint64', FhevmType.euint64, args);
    return {
      externalEuint64: handle,
      inputProof,
    };
  }

  public async encryptUint128(args: EncryptArgs<number | bigint>): Promise<{
    externalEuint128: Hex;
    inputProof: Hex;
  }> {
    const { handle, inputProof } = await this.#encryptOne('encryptUint128', FhevmType.euint128, args);
    return {
      externalEuint128: handle,
      inputProof,
    };
  }

  public async encryptUint256(args: EncryptArgs<number | bigint>): Promise<{
    externalEuint256: Hex;
    inputProof: Hex;
  }> {
    const { handle, inputProof } = await this.#encryptOne('encryptUint256', FhevmType.euint256, args);
    return {
      externalEuint256: handle,
      inputProof,
    };
  }

  public async encryptAddress(args: EncryptArgs<string>): Promise<{
    externalEaddress: Hex;
    inputProof: Hex;
  }> {
    const { handle, inputProof } = await this.#encryptOne('encryptAddress', FhevmType.eaddress, args);
    return {
      externalEaddress: handle,
      inputProof,
    };
  }

  //////////////////////////////////////////////////////////////////////////////
  // Decrypt Single Public Value
  //////////////////////////////////////////////////////////////////////////////

  public async decryptPublicBool(args: { readonly ebool: Hex }): Promise<boolean> {
    return asBoolean(
      await this.#decryptPublic({
        method: 'decryptPublicBool',
        expected: FhevmType.ebool,
        handle: args.ebool,
      }),
      args.ebool,
    );
  }

  public async decryptPublicUint8(args: { readonly euint8: Hex }): Promise<number> {
    return this.#decryptPublicToNumber({
      method: 'decryptPublicUint8',
      expected: FhevmType.euint8,
      handle: args.euint8,
    });
  }

  public async decryptPublicUint16(args: { readonly euint16: Hex }): Promise<number> {
    return this.#decryptPublicToNumber({
      method: 'decryptPublicUint16',
      expected: FhevmType.euint16,
      handle: args.euint16,
    });
  }

  public async decryptPublicUint32(args: { readonly euint32: Hex }): Promise<number> {
    return this.#decryptPublicToNumber({
      method: 'decryptPublicUint32',
      expected: FhevmType.euint32,
      handle: args.euint32,
    });
  }

  public async decryptPublicUint64(args: { readonly euint64: Hex }): Promise<bigint> {
    return this.#decryptPublicToBigInt({
      method: 'decryptPublicUint64',
      expected: FhevmType.euint64,
      handle: args.euint64,
    });
  }

  public async decryptPublicUint128(args: { readonly euint128: Hex }): Promise<bigint> {
    return this.#decryptPublicToBigInt({
      method: 'decryptPublicUint128',
      expected: FhevmType.euint128,
      handle: args.euint128,
    });
  }

  public async decryptPublicUint256(args: { readonly euint256: Hex }): Promise<bigint> {
    return this.#decryptPublicToBigInt({
      method: 'decryptPublicUint256',
      expected: FhevmType.euint256,
      handle: args.euint256,
    });
  }

  public async decryptPublicAddress(args: { readonly eaddress: Hex }): Promise<Hex> {
    return asAddress(
      await this.#decryptPublic({
        method: 'decryptPublicAddress',
        expected: FhevmType.eaddress,
        handle: args.eaddress,
      }),
      args.eaddress,
    );
  }

  //////////////////////////////////////////////////////////////////////////////
  // Private Helpers
  //////////////////////////////////////////////////////////////////////////////

  /**
   * euint8/16/32 come back as a `number`; every value of those widths is a safe integer.
   */
  async #decryptPublicToNumber(args: HandleArgs): Promise<number> {
    const { method, expected, handle } = args;
    const value = asBigInt(await this.#decryptPublic(args), handle);
    return decryptedToNumber({
      method: `fhevm.helpers.${method}`,
      fhevmType: expected,
      value,
      handle,
    });
  }

  /**
   * euint64 and wider stay a `bigint`. The range check is the same one, minus the narrowing.
   */
  async #decryptPublicToBigInt(args: HandleArgs): Promise<bigint> {
    const { method, expected, handle } = args;
    const value = asBigInt(await this.#decryptPublic(args), handle);
    return assertDecryptedFitsType({
      method: `fhevm.helpers.${method}`,
      fhevmType: expected,
      value,
      handle,
    });
  }

  /**
   * Reads the cleartext behind `handle`, after checking the handle really carries `expected`. Without
   * that check `decryptPublicUint8({ euint8: <an euint64 handle> })` would go through and hand back a
   * value the declared `number` return cannot hold — the type name in the argument is a claim by the
   * caller, and the handle's own byte 30 is the fact.
   */
  #assertHandleIs(args: HandleArgs): void {
    const { method, expected, handle } = args;
    // Uninitialized FIRST. The zero word's byte 30 is 0x00, which is `FhevmType.ebool`, so a type check
    // placed ahead of this would report the zero handle as "a ebool, not a euint32" — a diagnosis about
    // the wrong thing. It is not an ebool; it is not a handle.
    assertHandleIsInitialized(handle);

    const info = parseFhevmHandle(handle);
    // The client knows the chain this connection talks to, so no extra wiring is needed here.
    assertHandleChainId(`fhevm.helpers.${method}`, info, this.#getClient().chain.id);
    if (info.fhevmType !== expected) {
      throw new HardhatPluginError(
        PLUGIN_ID,
        `fhevm.helpers.${method}: handle '${handle}' is a ${info.typeName}, not a ${FhevmType[expected]}.`,
      );
    }
  }

  async #decryptPublic(args: HandleArgs): Promise<TypedValueLike> {
    this.#assertHandleIs(args);
    return publicDecryptOne(this.#getClient(), args.handle);
  }

  /**
   * The same read, keeping the KMS proof the SDK returns alongside it, so a test can hand
   * `checkSignaturesArgs` straight to a contract's `verify(...)`. One handle in, one value out: the
   * SDK answers positionally, so `clearValues[0]` is this handle's — there is no second candidate.
   */
  async #decryptPublicWithSignatures(args: HandleArgs): Promise<{
    value: TypedValueLike;
    checkSignaturesArgs: FhevmCheckSignaturesArgs;
  }> {
    this.#assertHandleIs(args);
    const res = await this.#getClient().decryptPublicValuesWithSignatures({ encryptedValues: [args.handle] });
    // `clearValues` is typed `NonEmptyReadonlyArray`, and one handle went in, so `[0]` is this
    // handle's value and cannot be undefined — no runtime guard to write here.
    return {
      value: res.clearValues[0],
      checkSignaturesArgs: {
        // Copied out of the SDK's readonly tuple so callers get a plain array they may sort or slice.
        handlesList: [...res.checkSignaturesArgs.handlesList],
        abiEncodedCleartexts: res.checkSignaturesArgs.abiEncodedCleartexts,
        decryptionProof: res.checkSignaturesArgs.decryptionProof,
      },
    };
  }

  public async decryptPublicBoolWithSignatures(args: { readonly ebool: Hex }): Promise<{
    clearValue: boolean;
    checkSignaturesArgs: FhevmCheckSignaturesArgs;
  }> {
    const { value, checkSignaturesArgs } = await this.#decryptPublicWithSignatures({
      method: 'decryptPublicBoolWithSignatures',
      expected: FhevmType.ebool,
      handle: args.ebool,
    });
    return {
      clearValue: asBoolean(value, args.ebool),
      checkSignaturesArgs,
    };
  }

  public async decryptPublicUint8WithSignatures(args: { readonly euint8: Hex }): Promise<{
    clearValue: number;
    checkSignaturesArgs: FhevmCheckSignaturesArgs;
  }> {
    const { value, checkSignaturesArgs } = await this.#decryptPublicWithSignatures({
      method: 'decryptPublicUint8WithSignatures',
      expected: FhevmType.euint8,
      handle: args.euint8,
    });
    return {
      clearValue: decryptedToNumber({
        method: `fhevm.helpers.decryptPublicUint8WithSignatures`,
        fhevmType: FhevmType.euint8,
        value: asBigInt(value, args.euint8),
        handle: args.euint8,
      }),
      checkSignaturesArgs,
    };
  }

  public async decryptPublicUint16WithSignatures(args: { readonly euint16: Hex }): Promise<{
    clearValue: number;
    checkSignaturesArgs: FhevmCheckSignaturesArgs;
  }> {
    const { value, checkSignaturesArgs } = await this.#decryptPublicWithSignatures({
      method: 'decryptPublicUint16WithSignatures',
      expected: FhevmType.euint16,
      handle: args.euint16,
    });
    return {
      clearValue: decryptedToNumber({
        method: `fhevm.helpers.decryptPublicUint16WithSignatures`,
        fhevmType: FhevmType.euint16,
        value: asBigInt(value, args.euint16),
        handle: args.euint16,
      }),
      checkSignaturesArgs,
    };
  }

  public async decryptPublicUint32WithSignatures(args: { readonly euint32: Hex }): Promise<{
    clearValue: number;
    checkSignaturesArgs: FhevmCheckSignaturesArgs;
  }> {
    const { value, checkSignaturesArgs } = await this.#decryptPublicWithSignatures({
      method: 'decryptPublicUint32WithSignatures',
      expected: FhevmType.euint32,
      handle: args.euint32,
    });
    return {
      clearValue: decryptedToNumber({
        method: `fhevm.helpers.decryptPublicUint32WithSignatures`,
        fhevmType: FhevmType.euint32,
        value: asBigInt(value, args.euint32),
        handle: args.euint32,
      }),
      checkSignaturesArgs,
    };
  }

  public async decryptPublicUint64WithSignatures(args: { readonly euint64: Hex }): Promise<{
    clearValue: bigint;
    checkSignaturesArgs: FhevmCheckSignaturesArgs;
  }> {
    const { value, checkSignaturesArgs } = await this.#decryptPublicWithSignatures({
      method: 'decryptPublicUint64WithSignatures',
      expected: FhevmType.euint64,
      handle: args.euint64,
    });
    return {
      clearValue: assertDecryptedFitsType({
        method: `fhevm.helpers.decryptPublicUint64WithSignatures`,
        fhevmType: FhevmType.euint64,
        value: asBigInt(value, args.euint64),
        handle: args.euint64,
      }),
      checkSignaturesArgs,
    };
  }

  public async decryptPublicUint128WithSignatures(args: { readonly euint128: Hex }): Promise<{
    clearValue: bigint;
    checkSignaturesArgs: FhevmCheckSignaturesArgs;
  }> {
    const { value, checkSignaturesArgs } = await this.#decryptPublicWithSignatures({
      method: 'decryptPublicUint128WithSignatures',
      expected: FhevmType.euint128,
      handle: args.euint128,
    });
    return {
      clearValue: assertDecryptedFitsType({
        method: `fhevm.helpers.decryptPublicUint128WithSignatures`,
        fhevmType: FhevmType.euint128,
        value: asBigInt(value, args.euint128),
        handle: args.euint128,
      }),
      checkSignaturesArgs,
    };
  }

  public async decryptPublicUint256WithSignatures(args: { readonly euint256: Hex }): Promise<{
    clearValue: bigint;
    checkSignaturesArgs: FhevmCheckSignaturesArgs;
  }> {
    const { value, checkSignaturesArgs } = await this.#decryptPublicWithSignatures({
      method: 'decryptPublicUint256WithSignatures',
      expected: FhevmType.euint256,
      handle: args.euint256,
    });
    return {
      clearValue: assertDecryptedFitsType({
        method: `fhevm.helpers.decryptPublicUint256WithSignatures`,
        fhevmType: FhevmType.euint256,
        value: asBigInt(value, args.euint256),
        handle: args.euint256,
      }),
      checkSignaturesArgs,
    };
  }

  public async decryptPublicAddressWithSignatures(args: { readonly eaddress: Hex }): Promise<{
    clearValue: Hex;
    checkSignaturesArgs: FhevmCheckSignaturesArgs;
  }> {
    const { value, checkSignaturesArgs } = await this.#decryptPublicWithSignatures({
      method: 'decryptPublicAddressWithSignatures',
      expected: FhevmType.eaddress,
      handle: args.eaddress,
    });
    return {
      clearValue: asAddress(value, args.eaddress),
      checkSignaturesArgs,
    };
  }

  public async decryptBool(args: {
    readonly ebool: Hex;
    readonly contractAddress: string;
    readonly userAddress: string;
    readonly options?: FhevmDecryptOptions | undefined;
  }): Promise<boolean> {
    const value = await this.#decryptUser('decryptBool', FhevmType.ebool, {
      ...args,
      handle: args.ebool,
    });
    return asBoolean(value, args.ebool);
  }

  public async decryptUint8(args: {
    readonly euint8: Hex;
    readonly contractAddress: string;
    readonly userAddress: string;
    readonly options?: FhevmDecryptOptions | undefined;
  }): Promise<number> {
    const value = await this.#decryptUser('decryptUint8', FhevmType.euint8, {
      ...args,
      handle: args.euint8,
    });
    return decryptedToNumber({
      method: `fhevm.helpers.decryptUint8`,
      fhevmType: FhevmType.euint8,
      value: asBigInt(value, args.euint8),
      handle: args.euint8,
    });
  }

  public async decryptUint16(args: {
    readonly euint16: Hex;
    readonly contractAddress: string;
    readonly userAddress: string;
    readonly options?: FhevmDecryptOptions | undefined;
  }): Promise<number> {
    const value = await this.#decryptUser('decryptUint16', FhevmType.euint16, {
      ...args,
      handle: args.euint16,
    });
    return decryptedToNumber({
      method: `fhevm.helpers.decryptUint16`,
      fhevmType: FhevmType.euint16,
      value: asBigInt(value, args.euint16),
      handle: args.euint16,
    });
  }

  public async decryptUint32(args: {
    readonly euint32: Hex;
    readonly contractAddress: string;
    readonly userAddress: string;
    readonly options?: FhevmDecryptOptions | undefined;
  }): Promise<number> {
    const value = await this.#decryptUser('decryptUint32', FhevmType.euint32, {
      ...args,
      handle: args.euint32,
    });
    return decryptedToNumber({
      method: `fhevm.helpers.decryptUint32`,
      fhevmType: FhevmType.euint32,
      value: asBigInt(value, args.euint32),
      handle: args.euint32,
    });
  }

  public async decryptUint64(args: {
    readonly euint64: Hex;
    readonly contractAddress: string;
    readonly userAddress: string;
    readonly options?: FhevmDecryptOptions | undefined;
  }): Promise<bigint> {
    const value = await this.#decryptUser('decryptUint64', FhevmType.euint64, {
      ...args,
      handle: args.euint64,
    });
    return assertDecryptedFitsType({
      method: `fhevm.helpers.decryptUint64`,
      fhevmType: FhevmType.euint64,
      value: asBigInt(value, args.euint64),
      handle: args.euint64,
    });
  }

  public async decryptUint128(args: {
    readonly euint128: Hex;
    readonly contractAddress: string;
    readonly userAddress: string;
    readonly options?: FhevmDecryptOptions | undefined;
  }): Promise<bigint> {
    const value = await this.#decryptUser('decryptUint128', FhevmType.euint128, {
      ...args,
      handle: args.euint128,
    });
    return assertDecryptedFitsType({
      method: `fhevm.helpers.decryptUint128`,
      fhevmType: FhevmType.euint128,
      value: asBigInt(value, args.euint128),
      handle: args.euint128,
    });
  }

  public async decryptUint256(args: {
    readonly euint256: Hex;
    readonly contractAddress: string;
    readonly userAddress: string;
    readonly options?: FhevmDecryptOptions | undefined;
  }): Promise<bigint> {
    const value = await this.#decryptUser('decryptUint256', FhevmType.euint256, {
      ...args,
      handle: args.euint256,
    });
    return assertDecryptedFitsType({
      method: `fhevm.helpers.decryptUint256`,
      fhevmType: FhevmType.euint256,
      value: asBigInt(value, args.euint256),
      handle: args.euint256,
    });
  }

  public async decryptAddress(args: {
    readonly eaddress: Hex;
    readonly contractAddress: string;
    readonly userAddress: string;
    readonly options?: FhevmDecryptOptions | undefined;
  }): Promise<Hex> {
    const value = await this.#decryptUser('decryptAddress', FhevmType.eaddress, {
      ...args,
      handle: args.eaddress,
    });
    return asAddress(value, args.eaddress);
  }

  async #encryptOne(
    method: string,
    fhevmType: FhevmType,
    args: EncryptArgs<boolean | number | bigint | string>,
  ): Promise<{
    handle: Hex;
    inputProof: Hex;
  }> {
    return encryptOne({
      client: this.#getClient(),
      method: `fhevm.helpers.${method}`,
      fhevmType,
      value: args.value,
      contractAddress: args.contractAddress as Address,
      userAddress: args.userAddress as Address,
    });
  }
}
