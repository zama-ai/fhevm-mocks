// The HCU engine. Unit: the price bridge answers every priced event and refuses the rest, the
// handle parser reads the protocol layout, a synthetic receipt walks depth through a chain. Live: a
// `trivialEncrypt` receipt costs exactly the table's price.
//
// Tests import the BUILT payload (pkg/_esm); see connection.test.ts.

import type { NetworkConnection } from 'hardhat/types/network';
import type { TestContext } from 'node:test';
import type { Abi, LogTopic } from 'viem';
import type { FhevmLog } from '#esm/types-p.js';
import type { FhevmContractWrapper } from '#esm/internal/contracts.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHardhatRuntimeEnvironment } from 'hardhat/hre';
import { HardhatPluginError } from 'hardhat/plugins';
import { encodeAbiParameters, encodeEventTopics, encodeFunctionData } from 'viem';
import plugin, { getHCU as publicGetHCU } from '#esm/index.js';
import { FhevmType } from '#esm/types-p.js';
import { developmentChain, developmentPublicClient } from '#esm/internal/clients.js';
import { FhevmCleartextContractsRepository } from '#esm/internal/contracts.js';
import { precomputeLocalhostAddresses } from '#esm/internal/deploy.js';
import { COPROCESSOR_EVENT_NAMES } from '#esm/internal/events.js';
import { parseFhevmHandle } from '#esm/internal/fhevmHandle.js';
import { getFheTypeName, getFheTypeNameFromByte } from '#esm/internal/hcu/fheTypeName.js';
import { computeReceiptHCU, computeTransactionHCU } from '#esm/internal/hcu/hcu.js';
import { HCU_PRICE_BY_EVENT, getBucketedHCU, getHCU, hcuPriceOf } from '#esm/internal/hcu/prices.js';
import { ALL_OPERATORS_PRICES } from '#esm/internal/vendored/operatorsPrices.js';

type AbiItem = Abi[number];

const ALICE = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const TX_HASH = `0x${'22'.repeat(32)}` as const;
const _isPluginError = (e: unknown): boolean => e instanceof HardhatPluginError;

/**
 * A computed handle of `fhevmType` on chain 31337, hash bytes taken from `seed`.
 */
function _handle(seed: number, fhevmType: FhevmType, computed = true): `0x${string}` {
  const hash = seed.toString(16).padStart(2, '0').repeat(21);
  const index = computed ? 'ff' : '00';
  const chainId = (31337).toString(16).padStart(16, '0');
  return `0x${hash}${index}${chainId}${fhevmType.toString(16).padStart(2, '0')}00`;
}

async function _withExecutor<T>(
  fn: (executor: FhevmContractWrapper, connection: Awaited<ReturnType<typeof _open>>) => Promise<T> | T,
): Promise<T> {
  const connection = await _open();
  try {
    const client = developmentPublicClient(connection.provider, await developmentChain(connection.provider));
    const { fhevmAddresses, cleartextAddresses, pauserSetAddress } = precomputeLocalhostAddresses();
    const repository = new FhevmCleartextContractsRepository(client, {
      ...fhevmAddresses,
      ...cleartextAddresses,
      pauserSetAddress,
    });
    return await fn(repository.fhevmExecutor, connection);
  } finally {
    await connection.close();
  }
}

async function _open(): ReturnType<Awaited<ReturnType<typeof createHardhatRuntimeEnvironment>>['network']['create']> {
  const hre = await createHardhatRuntimeEnvironment({ plugins: [plugin] });
  return hre.network.create();
}

void test('the price bridge covers every operator event and nothing else', () => {
  for (const name of COPROCESSOR_EVENT_NAMES) {
    assert.equal(hcuPriceOf(name) !== undefined, name !== 'VerifyInput', name);
  }
  assert.equal(hcuPriceOf('FheMulDiv'), ALL_OPERATORS_PRICES.fheMulDiv);
  assert.equal(Object.hasOwn(HCU_PRICE_BY_EVENT, 'toString'), false);
  assert.equal(getHCU('FheAdd', 'Uint32', { scalar: true }), ALL_OPERATORS_PRICES.fheAdd.scalar?.Uint32);
  assert.equal(getHCU('FheAdd', 'Uint32'), ALL_OPERATORS_PRICES.fheAdd.nonScalar?.Uint32);
  assert.equal(getHCU('TrivialEncrypt', 'Uint64'), ALL_OPERATORS_PRICES.trivialEncrypt.types?.Uint64);
  assert.equal(getHCU('FheSum', 'Uint8', { n: 25 }), ALL_OPERATORS_PRICES.fheSum.nBucketed?.Uint8?.le30);
  assert.throws(() => getHCU('FheSum', 'Uint8'), _isPluginError);
  assert.throws(() => getHCU('FheSum', 'Uint64', { n: 1000 }), _isPluginError);
  assert.throws(() => getHCU('VerifyInput', 'Uint8'), _isPluginError);
  assert.throws(() => getHCU('FheAdd', 'Bool'), _isPluginError);
  assert.equal(
    getBucketedHCU(
      {
        le10: 1,
        le30: 2,
      },
      10,
    ),
    1,
  );
  assert.equal(
    getBucketedHCU(
      {
        le10: 1,
        le30: 2,
      },
      11,
    ),
    2,
  );
});

void test('type names and handles follow the protocol layout', () => {
  assert.equal(getFheTypeName(FhevmType.euint32), 'Uint32');
  assert.equal(getFheTypeName(FhevmType.eaddress), 'Uint160');
  assert.throws(() => getFheTypeName(FhevmType.euint4), _isPluginError);
  assert.equal(getFheTypeNameFromByte(0), 'Bool');
  assert.throws(() => getFheTypeNameFromByte(99), _isPluginError);

  const h = _handle(0xab, FhevmType.euint64);
  const info = parseFhevmHandle(h);
  assert.equal(info.chainId, 31337);
  assert.equal(info.fhevmType, FhevmType.euint64);
  assert.equal(info.typeName, 'euint64');
  assert.equal(info.computed, true);
  assert.equal(info.version, 0);
  assert.equal(parseFhevmHandle(_handle(1, FhevmType.ebool, false)).computed, false);
  assert.throws(() => parseFhevmHandle('0x1234'), _isPluginError);
  assert.throws(() => parseFhevmHandle(`0x${'00'.repeat(30)}6300`), _isPluginError);
});

void test('FheMulDiv is priced on factor2 alone, in its own scalar encoding', async (t: TestContext) => {
  // (factor1 * factor2) / divisor: the divisor is always a plain value, and the scalar flag is not the usual
  // 0x01 — HCULimit.sol says 0x01 means factor2 is ENCRYPTED and 0x03 that it is scalar.
  await _withExecutor((executor: FhevmContractWrapper) => {
    if (!executor.abi.some((item: AbiItem) => item.type === 'event' && item.name === 'FheMulDiv')) {
      t.skip('this executor has no FheMulDiv event (it arrives with the 0.14 protocol line)');
      return;
    }
    const f1 = _handle(1, FhevmType.euint32);
    const f2 = _handle(2, FhevmType.euint32);
    const divisor = `0x${'00'.repeat(31)}07` as const;
    const params = [
      { type: 'bytes32' },
      { type: 'bytes32' },
      { type: 'bytes32' },
      { type: 'bytes1' },
      { type: 'bytes32' },
    ];
    const mulDiv = (scalarByte: `0x${string}`, result: `0x${string}`): FhevmLog => ({
      address: executor.address,
      topics: encodeEventTopics({
        abi: executor.abi,
        eventName: 'FheMulDiv',
        args: { caller: ALICE },
      }).filter((topic: LogTopic): topic is `0x${string}` => typeof topic === 'string'),
      data: encodeAbiParameters(params, [f1, f2, divisor, scalarByte, result]),
      blockNumber: 1n,
      logIndex: 0,
      transactionHash: TX_HASH,
      transactionIndex: 0,
    });
    const priceOf = (scalar: boolean): number =>
      (scalar ? ALL_OPERATORS_PRICES.fheMulDiv.scalar?.Uint32 : ALL_OPERATORS_PRICES.fheMulDiv.nonScalar?.Uint32) ?? -1;
    const receipt = (log: FhevmLog) => ({
      status: 'success' as const,
      transactionHash: TX_HASH,
      logs: [log],
    });

    // Nothing in this receipt created f1 or f2, so their depth is 0 and the result's depth is the op alone.
    const r3 = _handle(3, FhevmType.euint32);
    const scalar = computeReceiptHCU(executor, receipt(mulDiv('0x03', r3)));
    assert.equal(scalar.globalHCU, priceOf(true));
    assert.equal(scalar.HCUDepthByHandle[r3], priceOf(true));

    const r4 = _handle(4, FhevmType.euint32);
    const encrypted = computeReceiptHCU(executor, receipt(mulDiv('0x01', r4)));
    assert.equal(encrypted.globalHCU, priceOf(false));
    assert.notEqual(priceOf(true), priceOf(false), 'the two columns must differ for this test to mean anything');

    // The flag every other operator uses is not a valid fheMulDiv flag: a log carrying it is malformed.
    assert.throws(
      () => computeReceiptHCU(executor, receipt(mulDiv('0x00', _handle(5, FhevmType.euint32)))),
      _isPluginError,
    );
  });
});

void test('a synthetic receipt walks HCU depth through the dependency chain', async () => {
  await _withExecutor((executor: FhevmContractWrapper) => {
    const h1 = _handle(1, FhevmType.euint32);
    const h2 = _handle(2, FhevmType.euint32);
    const h3 = _handle(3, FhevmType.euint32);
    const log = (eventName: string, params: ReadonlyArray<{ type: string }>, values: readonly unknown[]): FhevmLog => ({
      address: executor.address,
      topics: encodeEventTopics({
        abi: executor.abi,
        eventName,
        args: { caller: ALICE },
      }).filter((t: LogTopic): t is `0x${string}` => typeof t === 'string'),
      data: encodeAbiParameters(params, values),
      blockNumber: 1n,
      logIndex: 0,
      transactionHash: TX_HASH,
      transactionIndex: 0,
    });
    const trivial = log('TrivialEncrypt', [{ type: 'uint256' }, { type: 'uint8' }, { type: 'bytes32' }], [7n, 4, h1]);
    const add = log(
      'FheAdd',
      [{ type: 'bytes32' }, { type: 'bytes32' }, { type: 'bytes1' }, { type: 'bytes32' }],
      [h1, h2, '0x00', h3],
    );
    const info = computeReceiptHCU(executor, {
      status: 'success',
      transactionHash: TX_HASH,
      logs: [trivial, add],
    });

    const trivialPrice = ALL_OPERATORS_PRICES.trivialEncrypt.types?.Uint32 ?? -1;
    const addPrice = ALL_OPERATORS_PRICES.fheAdd.nonScalar?.Uint32 ?? -1;
    assert.equal(info.transactionHash, TX_HASH);
    assert.equal(info.globalHCU, trivialPrice + addPrice);
    assert.equal(info.HCUDepthByHandle[h1], trivialPrice);
    assert.equal(info.HCUDepthByHandle[h3], addPrice + trivialPrice);
    assert.equal(info.maxHCUDepth, addPrice + trivialPrice);

    // ethers shape, and a reverted receipt.
    assert.equal(
      computeReceiptHCU(executor, {
        status: 1,
        hash: TX_HASH,
        logs: [trivial],
      }).globalHCU,
      trivialPrice,
    );
    assert.throws(
      () =>
        computeReceiptHCU(executor, {
          status: 0,
          hash: TX_HASH,
          logs: [],
        }),
      _isPluginError,
    );
  });
});

void test('a live trivialEncrypt costs exactly the table price', async () => {
  await _withExecutor(async (executor: FhevmContractWrapper, connection: NetworkConnection<string>) => {
    const [from] = (await connection.provider.request({ method: 'eth_accounts' })) as Array<`0x${string}`>;
    const hash = (await connection.provider.request({
      method: 'eth_sendTransaction',
      params: [
        {
          from,
          to: executor.address,
          data: encodeFunctionData({
            abi: executor.abi,
            functionName: 'trivialEncrypt',
            args: [42n, 4],
          }),
        },
      ],
    })) as `0x${string}`;
    const client = developmentPublicClient(connection.provider, await developmentChain(connection.provider));
    const receipt = await client.getTransactionReceipt({ hash });

    const info = computeReceiptHCU(executor, receipt);
    const price = ALL_OPERATORS_PRICES.trivialEncrypt.types?.Uint32 ?? -1;
    assert.equal(publicGetHCU('TrivialEncrypt', 'Uint32'), price);
    // Fetching by hash must reach the same answer as pricing the receipt we already hold.
    assert.deepEqual(await computeTransactionHCU(executor, client, hash), info);
    // The public surface answers the same, and names the result handle's type.
    const viaFhevm = await connection.fhevm.computeTransactionHCU(hash);
    assert.deepEqual(viaFhevm, info);
    const [resultHandle] = Object.keys(info.HCUDepthByHandle) as Array<`0x${string}`>;
    assert.ok(resultHandle !== undefined);
    // `fhevm.typeof` is gone from the surface; the handle decoder it wrapped still names the type.
    assert.equal(parseFhevmHandle(resultHandle).typeName, 'euint32');
    assert.throws(() => parseFhevmHandle('0x1234'), _isPluginError);
    assert.equal(info.globalHCU, price);
    assert.equal(info.maxHCUDepth, price);
    assert.equal(Object.keys(info.HCUDepthByHandle).length, 1);
    assert.equal(info.transactionHash, hash);
  });
});
