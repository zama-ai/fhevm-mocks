// Cleartext <vN> serves every sdk line from <vN-2> to <vN>. The same scenarios run against each line
// this package declares (utils/sdkLines.ts).
//
// A known gap is DATA, not a branch: `GAPS` predicts it from what the sdk builds and what the host serves, both read
// at run time, and the test asserts the failure. The day a fixed sdk is pinned, the call succeeds, the test fails, and
// the gap is removed on purpose.
//
// The second suite keeps ONE process across a KMS rotation, like a long-running app: the sdk caches the KMS context
// per process, so what it shows is how that app fares. sdk-kms-rotation.test.ts is the app that starts after it.
import type { Address, Hex } from 'viem';
import type { Env, GapContext, Permit, Scenario, SdkClient, SdkLine, SdkUpgrade } from './utils/sdkLines.ts';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { MNEMONIC, startAnvil, stopAnvil } from '@fhevm/sdk-common-dev';
import {
  ACL_ABI,
  DAY,
  SDK_LINES,
  UPGRADES,
  alice,
  bob,
  clearValueOf,
  connect,
  destroyPreviousKms,
  destroyedKmsContextRefusal,
  expectOutcome,
  loadPermit,
  makePubliclyDecryptable,
  publicDecryptAndVerify,
  rotateKms,
  send,
  signPermit,
  startEnv,
  storePermit,
  submitToNewProbe,
  userDecryptWith,
} from './utils/sdkLines.ts';
import { testPort } from '../../internal/testPorts.ts';

describe.skipIf(SDK_LINES.length === 0)('one KMS context', () => {
  let env: Env | undefined;
  const started = (): Env => {
    if (env === undefined) throw new Error('the stack did not start');
    return env;
  };

  beforeAll(async () => {
    env = await startEnv(
      startAnvil({
        port: testPort('sdk-compatibility-1'),
        mnemonic: MNEMONIC,
      }),
    );
  }, 120_000);

  afterAll(async () => {
    if (env !== undefined) await stopAnvil(env.anvil.process);
  });

  describe.each(SDK_LINES)('%s', (sdkName: string) => {
    let sdk: SdkLine;
    let client: SdkClient;
    let probeAddress: Address;
    let handle: Hex;
    const clear = clearValueOf(sdkName, 0);
    const context = (scenario: Scenario): GapContext => ({
      sdk,
      kmsVerifierVersion: started().kmsVerifierVersion,
      scenario,
    });

    beforeAll(async () => {
      ({ sdk, client } = await connect(started(), sdkName));
    });

    test('encrypts an input the host verifies on chain', async () => {
      await expectOutcome(context('encrypt'), async () => {
        ({ probeAddress, handle } = await submitToNewProbe(started(), client, clear));
      });
    });

    test('user-decrypts with a permit signed now', async () => {
      await expectOutcome(context('userDecrypt'), async () => {
        const permit = await signPermit({
          env: started(),
          client,
          user: alice,
          contractAddress: probeAddress,
        });
        expect(
          await userDecryptWith({
            client,
            permit,
            handle,
            contractAddress: probeAddress,
          }),
        ).toBe(clear);
      });
    });

    test('user-decrypts on behalf of a delegator', async () => {
      await expectOutcome(context('delegatedUserDecrypt'), async () => {
        const e = started();
        const { timestamp } = await e.publicClient.getBlock();
        await send({
          env: e,
          from: alice,
          address: e.stack.fhevmAddresses.aclAddress as Address,
          abi: ACL_ABI,
          functionName: 'delegateForUserDecryption',
          args: [bob.address, probeAddress, timestamp + BigInt(DAY)],
        });
        const permit = await signPermit({
          env: e,
          client,
          user: bob,
          contractAddress: probeAddress,
          delegatorAddress: alice.address,
        });
        expect(
          await userDecryptWith({
            client,
            permit,
            handle,
            contractAddress: probeAddress,
          }),
        ).toBe(clear);
      });
    });

    test('public-decrypts, and the KMSVerifier accepts the proof on chain', async () => {
      await makePubliclyDecryptable(started(), probeAddress);
      await expectOutcome(context('publicDecrypt'), async () => {
        expect(await publicDecryptAndVerify(started(), client, handle)).toBe(clear);
      });
    });
  });
});

// An app that upgrades its sdk keeps the permits it stored: one signed by an older line, then loaded and used by a
// newer one, on the same host and the same KMS committee.
describe.skipIf(UPGRADES.length === 0)('a permit signed by an older sdk line, used by a newer one', () => {
  let env: Env | undefined;
  const started = (): Env => {
    if (env === undefined) throw new Error('the stack did not start');
    return env;
  };

  beforeAll(async () => {
    env = await startEnv(
      startAnvil({
        port: testPort('sdk-compatibility-2'),
        mnemonic: MNEMONIC,
      }),
    );
  }, 120_000);

  afterAll(async () => {
    if (env !== undefined) await stopAnvil(env.anvil.process);
  });

  describe.each(UPGRADES)('signed by $olderName, used by $newerName', ({ olderName, newerName }: SdkUpgrade) => {
    test('user-decrypts with the stored permit', async () => {
      const e = started();
      const clear = 42n;
      const older = await connect(e, olderName);
      const { probeAddress, handle } = await submitToNewProbe(e, older.client, clear);
      const stored = await storePermit(
        older.client,
        await signPermit({
          env: e,
          client: older.client,
          user: alice,
          contractAddress: probeAddress,
        }),
      );
      const newer = await connect(e, newerName);
      await expectOutcome(
        {
          sdk: newer.sdk,
          kmsVerifierVersion: e.kmsVerifierVersion,
          scenario: 'permitFromAnOlderSdkLine',
        },
        async () => {
          const permit = await loadPermit(newer.client, stored);
          expect(
            await userDecryptWith({
              client: newer.client,
              permit,
              handle,
              contractAddress: probeAddress,
            }),
          ).toBe(clear);
        },
      );
    });
  });
});

// Every value and permit is made with the sdk under the first KMS context, then the committee is replaced, then each
// line carries on in the SAME process — a new client included, since all clients of one sdk copy share its cache.
describe.skipIf(SDK_LINES.length === 0)('across a KMS rotation, in a process that used the sdk before it', () => {
  let env: Env | undefined;
  const started = (): Env => {
    if (env === undefined) throw new Error('the stack did not start');
    return env;
  };
  type Made = {
    probeAddress: Address;
    handle: Hex;
    permit: Permit;
  };
  const made = new Map<string, Made>();

  beforeAll(async () => {
    const e = await startEnv(
      startAnvil({
        port: testPort('sdk-compatibility-3'),
        mnemonic: MNEMONIC,
      }),
    );
    env = e;
    for (const sdkName of SDK_LINES) {
      const { client } = await connect(e, sdkName);
      const { probeAddress, handle } = await submitToNewProbe(e, client, clearValueOf(sdkName, 100));
      await makePubliclyDecryptable(e, probeAddress);
      const permit = await signPermit({
        env: e,
        client,
        user: alice,
        contractAddress: probeAddress,
      });
      made.set(sdkName, {
        probeAddress,
        handle,
        permit,
      });
    }
    await rotateKms(e);
  }, 180_000);

  afterAll(async () => {
    if (env !== undefined) await stopAnvil(env.anvil.process);
  });

  describe.each(SDK_LINES)('%s', (sdkName: string) => {
    let sdk: SdkLine;
    let client: SdkClient;
    let earlier: Made;
    const clear = clearValueOf(sdkName, 100);
    const context = (scenario: Scenario): GapContext => ({
      sdk,
      kmsVerifierVersion: started().kmsVerifierVersion,
      scenario,
    });

    beforeAll(async () => {
      ({ sdk, client } = await connect(started(), sdkName));
      const entry = made.get(sdkName);
      if (entry === undefined) throw new Error(`nothing was made for ${sdkName}`);
      earlier = entry;
    });

    test('user-decrypts with a permit signed before the rotation', async () => {
      await expectOutcome(context('permitFromAnEarlierKmsContext'), async () => {
        expect(
          await userDecryptWith({
            client,
            permit: earlier.permit,
            handle: earlier.handle,
            contractAddress: earlier.probeAddress,
          }),
        ).toBe(clear);
      });
    });

    test('public-decrypts, and the KMSVerifier accepts the proof on chain', async () => {
      await expectOutcome(context('publicDecryptWithAStaleKmsContext'), async () => {
        expect(await publicDecryptAndVerify(started(), client, earlier.handle)).toBe(clear);
      });
    });

    test('user-decrypts with a permit signed after the rotation', async () => {
      await expectOutcome(context('userDecryptWithAStaleKmsContext'), async () => {
        const permit = await signPermit({
          env: started(),
          client,
          user: alice,
          contractAddress: earlier.probeAddress,
        });
        expect(
          await userDecryptWith({
            client,
            permit,
            handle: earlier.handle,
            contractAddress: earlier.probeAddress,
          }),
        ).toBe(clear);
      });
    });
  });
});

// Where that ends: once the committee retires, the ACL owner destroys the previous KMS context, and a permit signed in
// it stops working. Production refuses it too, so this is the behaviour itself, not a gap.
describe.skipIf(SDK_LINES.length === 0)('after the previous KMS context is destroyed', () => {
  let env: Env | undefined;
  const started = (): Env => {
    if (env === undefined) throw new Error('the stack did not start');
    return env;
  };
  type Made = {
    probeAddress: Address;
    handle: Hex;
    permit: Permit;
  };
  const made = new Map<string, Made>();

  beforeAll(async () => {
    const e = await startEnv(
      startAnvil({
        port: testPort('sdk-compatibility-4'),
        mnemonic: MNEMONIC,
      }),
    );
    env = e;
    for (const sdkName of SDK_LINES) {
      const { client } = await connect(e, sdkName);
      const { probeAddress, handle } = await submitToNewProbe(e, client, clearValueOf(sdkName, 50));
      const permit = await signPermit({
        env: e,
        client,
        user: alice,
        contractAddress: probeAddress,
      });
      made.set(sdkName, {
        probeAddress,
        handle,
        permit,
      });
    }
    await destroyPreviousKms(e, await rotateKms(e));
  }, 180_000);

  afterAll(async () => {
    if (env !== undefined) await stopAnvil(env.anvil.process);
  });

  describe.each(SDK_LINES)('%s', (sdkName: string) => {
    test('refuses a permit signed in the destroyed context', async () => {
      const { sdk, client } = await connect(started(), sdkName);
      const earlier = made.get(sdkName);
      if (earlier === undefined) throw new Error(`nothing was made for ${sdkName}`);
      await expect(
        userDecryptWith({
          client,
          permit: earlier.permit,
          handle: earlier.handle,
          contractAddress: earlier.probeAddress,
        }),
      ).rejects.toThrow(destroyedKmsContextRefusal(sdk));
    });
  });
});
