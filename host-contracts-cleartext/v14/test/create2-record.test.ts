// What the create2 coordinators stamp into a record so that `fhevm-npm check deployments` can place it in its
// stack's history: the `previous` link (path as the record will be archived, sha256 of the exact bytes) and the
// event record (the transactions that date it). No chain, no forge: the two functions are pure apart from files.

import type { TestContext } from 'node:test';
import type { JournalEntry } from '../create2-deploy/ts/common.ts';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import {
  eventRecord,
  observedTransaction,
  previousLink,
  PROXY_ROLES,
  recordedImplementations,
} from '../create2-deploy/ts/common.ts';
import { PACKAGE_ROOT_ABS_PATH } from '../internal/constants.ts';

const STACK = 'cleartext-v13-sepolia-2026-10-05-1';

function _scratch(t: test.TestContext): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'create2-record-')));
  t.after(() => {
    rmSync(dir, {
      recursive: true,
      force: true,
    });
  });
  return dir;
}

function _writeManifest(path: string, manifest: Record<string, unknown>): string {
  mkdirSync(resolve(path, '..'), { recursive: true });
  const text = `${JSON.stringify(manifest, null, 2)}\n`;
  writeFileSync(path, text);
  return text;
}

const _sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

void test('previous: a manifest in an event folder is linked as the new record will be archived', (t: TestContext) => {
  const root = _scratch(t);
  const previous = join(
    root,
    'repo/deployments/ethereum_sepolia',
    STACK,
    '00-deploy-v13.0-2026-10-05/record/manifest.json',
  );
  const text = _writeManifest(previous, {
    deploymentId: STACK,
    chainId: 11155111,
    version: '0.13',
  });
  // The operator works far from the repository; the record will land next to the previous event.
  const operator = join(root, 'ops/01-upgrade-v14.0-2026-11-02');

  const link = previousLink(previous, join(operator, 'record'), operator);
  assert.deepEqual(link, {
    path: '../../00-deploy-v13.0-2026-10-05/record/manifest.json',
    sha256: _sha256(text),
    deploymentId: STACK,
    chainId: 11155111,
    version: '0.13',
    // The legacy deploy has no packageVersion: the folder name stands for it.
    packageVersion: '0.13.0',
  });

  // A manifest that carries its own packageVersion wins over the folder name.
  _writeManifest(previous, {
    deploymentId: STACK,
    chainId: 11155111,
    version: '0.13',
    packageVersion: '0.13.4',
  });
  assert.equal(previousLink(previous, join(operator, 'record'), operator).packageVersion, '0.13.4');

  // A deeper out dir needs one more step up.
  assert.equal(
    previousLink(previous, join(operator, 'out/record'), operator).path,
    '../../../00-deploy-v13.0-2026-10-05/record/manifest.json',
  );
});

void test('previous: anywhere else, the plain relative path from the out dir', (t: TestContext) => {
  const root = _scratch(t);
  const previous = join(root, 'v13/create2-deploy/.out/manifest.json');
  _writeManifest(previous, {
    deploymentId: 'e2e',
    chainId: 31337,
    version: '0.13',
  });
  const outDir = join(root, 'operator/out');
  const link = previousLink(previous, outDir, join(root, 'operator'));
  assert.equal(link.path, '../../v13/create2-deploy/.out/manifest.json');
  assert.equal(link.packageVersion, undefined);
  // No config folder known: the same fallback.
  assert.equal(previousLink(previous, outDir, null).path, '../../v13/create2-deploy/.out/manifest.json');
});

// eslint-disable-next-line fhevm-devex/no-null-type -- `null` in the journal: not mined
const _tx = (hash: number, block: number | null, status: JournalEntry['status'] = 'ok'): JournalEntry => ({
  kind: 'tx',
  stage: 'x',
  hash: `0x${hash.toString(16).padStart(64, '0')}`,
  block,
  status,
});
const _timestamps = (block: number): number => 1_790_000_000 + block;

void test('event record: first and last mined transactions, and the defining one per kind', () => {
  const journal = [_tx(1, 10), _tx(2, 12), _tx(3, 11), _tx(4, null, 'unmined'), _tx(5, 13, 'REVERTED'), _tx(6, 12)];
  const at = (hash: number, block: number) => ({
    hash: `0x${hash.toString(16).padStart(64, '0')}`,
    block,
    blockTimestamp: _timestamps(block),
  });

  // A deploy is dated by its last transaction; ties in a block keep the journal's order.
  assert.deepEqual(
    eventRecord({
      kind: 'deploy',
      entries: journal,
      definingHash: null,
      timestampOf: _timestamps,
    }),
    {
      kind: 'deploy',
      defining: at(6, 12),
      first: at(1, 10),
      last: at(6, 12),
    },
  );
  // An upgrade by its ACLOwner.upgrade, whatever its place.
  const upgrade = eventRecord({
    kind: 'upgrade',
    entries: journal,
    definingHash: _tx(3, 11).hash?.toUpperCase().replace('0X', '0x') ?? null,
    timestampOf: _timestamps,
  });
  assert.notEqual(typeof upgrade, 'string');
  if (typeof upgrade !== 'string') assert.deepEqual(upgrade.defining, at(3, 11));
  // An attempt by its first transaction.
  const aborted = eventRecord({
    kind: 'aborted',
    entries: journal,
    definingHash: null,
    timestampOf: _timestamps,
  });
  if (typeof aborted !== 'string') assert.deepEqual(aborted.defining, at(1, 10));
});

/** The refusal reason, or a marker that would fail every match when a record was built instead. */
const _reason = (result: ReturnType<typeof eventRecord>): string => (typeof result === 'string' ? result : '(built)');

void test('event record: refused rather than guessed', () => {
  assert.equal(
    eventRecord({
      kind: 'deploy',
      entries: [_tx(4, null, 'unmined')],
      definingHash: null,
      timestampOf: _timestamps,
    }),
    'the journal holds no mined transaction (1 unmined (no block))',
  );
  assert.match(
    _reason(
      eventRecord({
        kind: 'upgrade',
        entries: [_tx(1, 10)],
        definingHash: _tx(9, 99).hash,
        timestampOf: _timestamps,
      }),
    ),
    /defining transaction 0x0+9 is not in the journal/,
  );
  assert.match(
    _reason(
      eventRecord({
        kind: 'deploy',
        entries: [_tx(1, 10)],
        definingHash: null,
        timestampOf: () => null,
      }),
    ),
    /did not return the timestamp of block 10/,
  );
});

void test('event record: an upgrade materialized from outside the tool is dated by its observed line', () => {
  const hash = `0x${'c245'.padEnd(64, '7')}`;
  const creates = [_tx(1, 10), _tx(2, 11)];
  const note = `ACLOwner.upgrade sent externally: ${hash}`;

  // What verify recorded before the fix: the hash only in the note. No hash, so no defining transaction.
  const hashless: JournalEntry = {
    kind: 'tx',
    stage: 'D',
    observed: true,
    note,
    block: 20,
    hash: null,
    status: 'ok',
  };
  assert.match(
    _reason(
      eventRecord({
        kind: 'upgrade',
        entries: [...creates, hashless],
        definingHash: hash,
        timestampOf: _timestamps,
      }),
    ),
    /defining transaction 0x.* is not in the journal/,
  );

  // What it records now: the hash and the receipt's fields, read off the chain.
  const observed = observedTransaction({
    stage: 'D',
    hash: hash.toUpperCase().replace('0X', '0x'),
    note,
    tx: {
      from: '0xD9F9298BbcD72843586e7E08DAe577E3a0aC8866',
      nonce: '0xf',
      to: '0xbBD7CAa5B0f924E35cd318e6Ea86Eef70A59248b',
    },
    rc: {
      blockNumber: '0x14',
      blockHash: `0x${'ab'.repeat(32)}`,
      status: '0x1',
      gasUsed: '0x141c58',
    },
    ts: 1_790_000_000,
  });
  assert.deepEqual(observed, {
    kind: 'tx',
    stage: 'D',
    hash,
    address: '0xbbd7caa5b0f924e35cd318e6ea86eef70a59248b',
    from: '0xd9f9298bbcd72843586e7e08dae577e3a0ac8866',
    nonce: 15,
    block: 20,
    blockHash: `0x${'ab'.repeat(32)}`,
    gasUsed: 1_317_976,
    status: 'ok',
    observed: true,
    note,
    ts: 1_790_000_000,
  });

  // A journal from before the fix keeps its hash-less line; the hashed line next to it is what dates the event.
  const record = eventRecord({
    kind: 'upgrade',
    entries: [...creates, hashless, observed],
    definingHash: hash,
    timestampOf: _timestamps,
  });
  assert.notEqual(typeof record, 'string', _reason(record));
  if (typeof record !== 'string') {
    assert.deepEqual(record.defining, {
      hash,
      block: 20,
      blockTimestamp: _timestamps(20),
    });
    assert.equal(record.first.block, 10);
    assert.equal(record.last.block, 20);
  }

  // A reverted external send is recorded as such, and dates nothing.
  const reverted = observedTransaction({
    stage: 'D',
    hash,
    note,
    tx: null,
    rc: {
      blockNumber: '0x14',
      status: '0x0',
    },
    ts: 0,
  });
  assert.equal(reverted.status, 'REVERTED');
  assert.match(
    _reason(
      eventRecord({
        kind: 'upgrade',
        entries: [...creates, reverted],
        definingHash: hash,
        timestampOf: _timestamps,
      }),
    ),
    /is not in the journal/,
  );
});

void test('recorded implementations: a deploy seals every proxy, an upgrade keeps what it left alone', () => {
  const a = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`;
  const deploy = {
    address: Object.fromEntries(PROXY_ROLES.map((role: string, i: number) => [`IMPL_${role}`, a(i + 1)])),
  };
  assert.deepEqual(
    recordedImplementations(deploy),
    Object.fromEntries(PROXY_ROLES.map((role: string, i: number) => [role, a(i + 1)])),
  );
  // An upgrade re-points ACL only; the others are what it found live.
  const upgrade = {
    address: {
      IMPL_ACL_ADDRESS: a(100).toUpperCase().replace('0X', '0x'),
      ACL_ADDRESS: a(200),
    },
    preUpgrade: {
      implementation: {
        ACL_ADDRESS: a(1),
        CLEARTEXT_DB_ADDRESS: a(9),
        JUNK: 'x',
      },
    },
  };
  assert.deepEqual(recordedImplementations(upgrade), {
    ACL_ADDRESS: a(100),
    CLEARTEXT_DB_ADDRESS: a(9),
  });
  assert.deepEqual(recordedImplementations({}), {});
});

void test('the archived Sepolia deploy record names the implementation of every proxy', () => {
  const path = join(
    PACKAGE_ROOT_ABS_PATH,
    '../../deployments/ethereum_sepolia/cleartext-v13-sepolia-2026-10-05-1/00-deploy-v13.0-2026-10-05/record/manifest.json',
  );
  const recorded = recordedImplementations(JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>);
  assert.deepEqual(Object.keys(recorded).sort(), [...PROXY_ROLES].sort());
});
