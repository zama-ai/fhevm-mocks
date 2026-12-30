// The FHEVMExecutor operator events in a transaction's logs. The HCU of a transaction is computed
// from them. The cleartexts are not: the cleartext stack evaluates operators on-chain.
// Logs may come from viem (`logIndex`) or ethers (`index`): both shapes fit.

import type { Hex } from 'viem';
import type { CoprocessorEvent, CoprocessorEventName, FhevmLog } from '../types-p.js';
import type { FhevmContractWrapper } from './contracts.js';
import { decodeEventLog, isHex } from 'viem';

/** Every event `FHEVMExecutor` emits for an operator or an input, per the host contracts' `FHEEvents.sol`. */
export const COPROCESSOR_EVENT_NAMES: readonly CoprocessorEventName[] = [
  'TrivialEncrypt',
  'FheAdd',
  'FheSub',
  'FheMul',
  'FheDiv',
  'FheRem',
  'FheBitAnd',
  'FheBitOr',
  'FheBitXor',
  'FheShl',
  'FheShr',
  'FheRotl',
  'FheRotr',
  'FheEq',
  'FheNe',
  'FheGe',
  'FheGt',
  'FheLe',
  'FheLt',
  'FheMin',
  'FheMax',
  'FheRand',
  'FheRandBounded',
  'FheNot',
  'FheNeg',
  'Cast',
  'FheIfThenElse',
  'FheSum',
  'FheIsIn',
  'FheMulDiv',
  'VerifyInput',
];

const NAMES: ReadonlySet<string> = new Set(COPROCESSOR_EVENT_NAMES);

export function isCoprocessorEventName(value: unknown): value is CoprocessorEventName {
  return typeof value === 'string' && NAMES.has(value);
}

export function parseCoprocessorEvents(
  executor: FhevmContractWrapper,
  // eslint-disable-next-line fhevm-devex/no-null-type
  logs: readonly FhevmLog[] | null | undefined,
): CoprocessorEvent[] {
  if (logs === null || logs === undefined) return [];
  const events: CoprocessorEvent[] = [];
  for (const log of logs) {
    if (log.address.toLowerCase() !== executor.address.toLowerCase()) continue;
    const event = _decodeCoprocessorEvent(executor, log);
    if (event !== undefined) events.push(event);
  }
  return events;
}

function _decodeCoprocessorEvent(executor: FhevmContractWrapper, log: FhevmLog): CoprocessorEvent | undefined {
  const topics = log.topics.filter((topic: string): topic is Hex => isHex(topic));
  const [signature, ...rest] = topics;
  if (signature === undefined || topics.length !== log.topics.length || !isHex(log.data)) return undefined;
  try {
    const { eventName, args } = decodeEventLog({
      abi: executor.abi,
      data: log.data,
      topics: [signature, ...rest],
    });
    if (!isCoprocessorEventName(eventName)) return undefined;
    return {
      eventName,
      args: args ?? {},
      index: log.logIndex ?? log.index ?? -1,
      blockNumber: Number(log.blockNumber ?? -1),
      transactionHash: _hexOrEmpty(log.transactionHash),
      transactionIndex: log.transactionIndex ?? -1,
    };
  } catch {
    return undefined;
  }
}

// eslint-disable-next-line fhevm-devex/no-null-type
function _hexOrEmpty(value: string | null | undefined): Hex {
  return value !== null && value !== undefined && isHex(value) ? value : '0x';
}
