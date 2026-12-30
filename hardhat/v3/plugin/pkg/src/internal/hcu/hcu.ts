// HCU (Homomorphic Complexity Units) a transaction consumed: the price of every executor operator
// event in its receipt, plus the deepest dependency chain by handle. Ported from v2's walk (itself from
// @fhevm/mock-utils); viem hands the events NAMED arguments, so each family reads its fields by name.

import type { Hex, PublicClient, TransactionReceipt } from 'viem';
import type { FhevmTransactionHCUInfo } from '../../types.js';
import type { CoprocessorEvent, FhevmTransactionReceipt } from '../../types-p.js';
import type { FhevmContractWrapper } from '../contracts.js';
import type { FheTypeName, HCUOperator } from './prices.js';
import { HardhatPluginError } from 'hardhat/plugins';
import { isHex, size } from 'viem';
import { PLUGIN_ID } from '../constants.js';
import { parseCoprocessorEvents } from '../events.js';
import { parseFhevmHandle } from '../fhevmHandle.js';
import { getFheTypeName, getFheTypeNameFromByte } from './fheTypeName.js';
import { getHCU, hcuPriceOf } from './prices.js';

type Args = Record<string, unknown>;

/**
 * The HCU of an already-fetched receipt. Pure: no IO, so the unit tests can hand it a synthetic
 * receipt, and {@link computeTransactionHCU} is the thin shell that fetches one.
 */
export function computeReceiptHCU(
  executor: FhevmContractWrapper,
  receipt: FhevmTransactionReceipt,
): FhevmTransactionHCUInfo {
  if (receipt.status === 'reverted' || receipt.status === 0) {
    throw new HardhatPluginError(PLUGIN_ID, 'Transaction reverted');
  }
  const depthByHandle: Record<Hex, number> = {};
  const depth = (handle: Hex): number => depthByHandle[handle] ?? 0;
  let total = 0;

  for (const event of parseCoprocessorEvents(executor, receipt.logs)) {
    const op = hcuPriceOf(event.eventName);
    if (op === undefined) continue;
    const { hcu, result, inputs } = _priceEvent(event, op);
    total += hcu;
    depthByHandle[result] = hcu + Math.max(0, ...inputs.map(depth));
  }

  return {
    transactionHash: _hexOrEmpty(receipt.transactionHash ?? receipt.hash),
    globalHCU: total,
    maxHCUDepth: Math.max(0, ...Object.values(depthByHandle)),
    HCUDepthByHandle: depthByHandle,
  };
}

/**
 * The HCU a mined transaction consumed, by hash. Fetches the receipt itself, so a caller no longer has
 * to hold on to one — `await tx.wait()` throws its receipt away in most of the suites that call this.
 */
export async function computeTransactionHCU(
  executor: FhevmContractWrapper,
  client: PublicClient,
  txHash: string,
): Promise<FhevmTransactionHCUInfo> {
  if (!isHex(txHash) || size(txHash) !== 32) {
    throw new HardhatPluginError(PLUGIN_ID, `computeTransactionHCU: '${txHash}' is not a 32-byte transaction hash.`);
  }
  let receipt: TransactionReceipt;
  try {
    receipt = await client.getTransactionReceipt({ hash: txHash });
  } catch {
    // viem throws `TransactionReceiptNotFoundError`; say which hash, and that it may be unmined.
    throw new HardhatPluginError(
      PLUGIN_ID,
      `computeTransactionHCU: no receipt for transaction '${txHash}' — is it mined on this network?`,
    );
  }
  return computeReceiptHCU(executor, receipt);
}

type PricedEvent = {
  readonly hcu: number;
  readonly result: Hex;
  readonly inputs: readonly Hex[];
};

function _priceEvent(event: CoprocessorEvent, op: HCUOperator): PricedEvent {
  const name = event.eventName;
  const args = event.args as Args;
  const result = _bytes32(args, 'result', name);

  switch (name) {
    case 'TrivialEncrypt':
      return {
        hcu: _typePrice(op, getFheTypeNameFromByte(_uint(args, 'toType', name))),
        result,
        inputs: [],
      };
    case 'Cast': {
      const ct = _bytes32(args, 'ct', name);
      return {
        hcu: _typePrice(op, _typeOf(ct)),
        result,
        inputs: [ct],
      };
    }
    case 'FheNot':
    case 'FheNeg': {
      const ct = _bytes32(args, 'ct', name);
      return {
        hcu: _typePrice(op, _typeOf(ct)),
        result,
        inputs: [ct],
      };
    }
    case 'FheAdd':
    case 'FheSub':
    case 'FheMul':
    case 'FheBitAnd':
    case 'FheBitOr':
    case 'FheBitXor':
    case 'FheShl':
    case 'FheShr':
    case 'FheRotl':
    case 'FheRotr':
    case 'FheMax':
    case 'FheMin':
      return _binary({
        args,
        name,
        op,
        result,
        pricedOn: 'result',
      });
    // Comparisons yield an ebool: priced on the left operand's type.
    case 'FheEq':
    case 'FheNe':
    case 'FheGe':
    case 'FheGt':
    case 'FheLe':
    case 'FheLt':
      return _binary({
        args,
        name,
        op,
        result,
        pricedOn: 'lhs',
      });
    case 'FheDiv':
    case 'FheRem': {
      const lhs = _bytes32(args, 'lhs', name);
      if (!_isScalar(args, name)) throw new HardhatPluginError(PLUGIN_ID, `Non-scalar ${name} not implemented yet`);
      return {
        hcu: op.scalar?.[_typeOf(result)] ?? 0,
        result,
        inputs: [lhs],
      };
    }
    case 'FheIfThenElse': {
      const inputs = [_bytes32(args, 'control', name), _bytes32(args, 'ifTrue', name), _bytes32(args, 'ifFalse', name)];
      return {
        hcu: _typePrice(op, _typeOf(result)),
        result,
        inputs,
      };
    }
    case 'FheRand':
      return {
        hcu: _typePrice(op, getFheTypeNameFromByte(_uint(args, 'randType', name))),
        result,
        inputs: [],
      };
    case 'FheRandBounded':
      return {
        hcu: _typePrice(op, _typeOf(result)),
        result,
        inputs: [],
      };
    case 'FheSum': {
      const values = _bytes32Array(args, 'values', name);
      return {
        hcu: getHCU(name, _typeOf(result), { n: values.length }),
        result,
        inputs: values,
      };
    }
    case 'FheIsIn': {
      const value = _bytes32(args, 'value', name);
      const values = _bytes32Array(args, 'values', name);
      return {
        hcu: getHCU(name, _typeOf(value), { n: values.length }),
        result,
        inputs: [value, ...values],
      };
    }
    case 'FheMulDiv': {
      // (factor1 * factor2) / divisor. The divisor is always a plain value, never a handle, and the scalar
      // flag speaks about factor2 alone — in its own encoding, not the 0x01 every other operator uses.
      // Emitted from the 0.14 protocol line on; an executor without the event simply never produces one.
      const factor1 = _bytes32(args, 'factor1', name);
      const factor2IsScalar = _mulDivFactor2IsScalar(args, name);
      const column = factor2IsScalar ? op.scalar : op.nonScalar;
      const inputs = factor2IsScalar ? [factor1] : [factor1, _bytes32(args, 'factor2', name)];
      return {
        hcu: column?.[_typeOf(result)] ?? 0,
        result,
        inputs,
      };
    }
    case 'VerifyInput':
      return {
        hcu: 0,
        result,
        inputs: [],
      };
  }
}

type BinaryParameters = {
  readonly args: Args;
  readonly name: string;
  readonly op: HCUOperator;
  readonly result: Hex;
  readonly pricedOn: 'result' | 'lhs';
};

/**
 * event <Name>(address indexed caller, bytes32 lhs, bytes32 rhs, bytes1 scalarByte, bytes32 result)
 */
function _binary(params: BinaryParameters): PricedEvent {
  const { args, name, op, result, pricedOn } = params;
  const lhs = _bytes32(args, 'lhs', name);
  const rhs = _bytes32(args, 'rhs', name);
  const scalar = _isScalar(args, name);
  const column = scalar ? op.scalar : op.nonScalar;
  const hcu = column?.[_typeOf(pricedOn === 'lhs' ? lhs : result)] ?? 0;
  // A scalar right operand has no depth of its own.
  return {
    hcu,
    result,
    inputs: scalar ? [lhs] : [lhs, rhs],
  };
}

function _typePrice(op: HCUOperator, type: FheTypeName): number {
  return op.types?.[type] ?? 0;
}

function _typeOf(handle: Hex): FheTypeName {
  return getFheTypeName(parseFhevmHandle(handle).fhevmType);
}

// fheMulDiv's scalarByte is not the usual flag (HCULimit.sol: FHE_MUL_DIV_FACTOR2_ENCRYPTED = 0x01,
// FHE_MUL_DIV_FACTOR2_SCALAR = 0x03). Read through `_isScalar`, 0x01 would price an ENCRYPTED factor2 as scalar.
const FHE_MUL_DIV_FACTOR2_ENCRYPTED = '0x01';
const FHE_MUL_DIV_FACTOR2_SCALAR = '0x03';

function _mulDivFactor2IsScalar(args: Args, name: string): boolean {
  const byte: unknown = args.scalarByte;
  if (byte === FHE_MUL_DIV_FACTOR2_SCALAR) return true;
  if (byte === FHE_MUL_DIV_FACTOR2_ENCRYPTED) return false;
  return _fail({
    eventName: name,
    key: 'scalarByte',
    expected: `${FHE_MUL_DIV_FACTOR2_ENCRYPTED} or ${FHE_MUL_DIV_FACTOR2_SCALAR}`,
    value: byte,
  });
}

function _isScalar(args: Args, name: string): boolean {
  const byte: unknown = args.scalarByte;
  if (typeof byte !== 'string' || !isHex(byte) || size(byte) !== 1)
    _fail({
      eventName: name,
      key: 'scalarByte',
      expected: 'a bytes1',
      value: byte,
    });
  return byte === '0x01';
}

function _bytes32(args: Args, key: string, name: string): Hex {
  const value: unknown = args[key];
  if (typeof value !== 'string' || !isHex(value) || size(value) !== 32)
    _fail({
      eventName: name,
      key,
      expected: 'a bytes32',
      value,
    });
  return value;
}

function _bytes32Array(args: Args, key: string, name: string): Hex[] {
  const value: unknown = args[key];
  if (!Array.isArray(value))
    _fail({
      eventName: name,
      key,
      expected: 'a bytes32[]',
      value,
    });
  return value.map((entry: unknown) => {
    if (typeof entry !== 'string' || !isHex(entry) || size(entry) !== 32)
      _fail({
        eventName: name,
        key,
        expected: 'a bytes32[]',
        value: entry,
      });
    return entry;
  });
}

function _uint(args: Args, key: string, name: string): number {
  const value: unknown = args[key];
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint' && value >= 0n && value <= 0xffn) return Number(value);
  return _fail({
    eventName: name,
    key,
    expected: 'a small unsigned integer',
    value,
  });
}

type FailParameters = {
  readonly eventName: string;
  readonly key: string;
  readonly expected: string;
  readonly value: unknown;
};

function _fail(params: FailParameters): never {
  const { eventName, key, expected, value } = params;
  throw new HardhatPluginError(
    PLUGIN_ID,
    `Unexpected ${eventName} event arg '${key}': expected ${expected}, got '${String(value)}'.`,
  );
}

function _hexOrEmpty(value: string | undefined): Hex {
  return value !== undefined && isHex(value) ? value : '0x';
}
