// The `explorers` stage publishes the source of a deployed stack on the block explorers of its chain.
//
// It never trusts the build alone: each contract is matched against the init code that its CREATE2 actually sent
// through the factory, and the constructor arguments are what follows the matched bytecode. These tests cover that
// match, the per-chain explorer config, the arguments handed to `forge verify-contract`, and the rule that one
// explorer's failure never fails another explorer or the deploy. No network, no forge.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';
import {
  explorerKeyVariable,
  explorersOutcome,
  factoryInitCode,
  isRateLimited,
  loadExplorers,
  matchCreates,
  parseExplorers,
  submissionFailure,
  verifyContractArgs,
  type ExplorerResult,
} from '../create2-deploy/ts/explorers.ts';

const SALT = 'ab'.repeat(32);
const PROXY_CODE = '6080604052aa';
const IMPL_CODE = '6080604052bb';
const ARGS_A = '00'.repeat(12) + '11'.repeat(20);
const ARGS_B = '00'.repeat(12) + '22'.repeat(20);

void test('the init code of a factory CREATE2 is its calldata after the 32-byte salt', () => {
  assert.equal(factoryInitCode(`0x${SALT}${PROXY_CODE}${ARGS_A}`), `${PROXY_CODE}${ARGS_A}`);
  assert.equal(factoryInitCode(`0X${SALT.toUpperCase()}${IMPL_CODE.toUpperCase()}`), IMPL_CODE);
  assert.throws(() => factoryInitCode(`0x${SALT}`), /no init code/);
  assert.throws(() => factoryInitCode('0x1234'), /no init code/);
});

void test('each create is matched to the artifact whose bytecode starts its init code', () => {
  const artifacts = [
    { name: 'ERC1967Proxy', source: 'pkg/src/erc1967/ERC1967Proxy.sol', bytecode: `0x${PROXY_CODE}` },
    { name: 'CleartextACL', source: 'pkg/src/cleartext/CleartextACL.sol', bytecode: `0x${IMPL_CODE}` },
  ];
  const creates = [
    { contract: 'ERC1967Proxy', address: '0x01', initCode: `${PROXY_CODE}${ARGS_A}` },
    { contract: 'ERC1967Proxy', address: '0x02', initCode: `${PROXY_CODE}${ARGS_B}` },
    { contract: 'CleartextACL', address: '0x03', initCode: IMPL_CODE },
  ];
  const { targets, mismatches } = matchCreates(creates, artifacts);
  assert.deepEqual(mismatches, []);
  assert.deepEqual(targets, [
    { contract: 'ERC1967Proxy', address: '0x01', id: 'pkg/src/erc1967/ERC1967Proxy.sol:ERC1967Proxy', args: ARGS_A },
    { contract: 'ERC1967Proxy', address: '0x02', id: 'pkg/src/erc1967/ERC1967Proxy.sol:ERC1967Proxy', args: ARGS_B },
    { contract: 'CleartextACL', address: '0x03', id: 'pkg/src/cleartext/CleartextACL.sol:CleartextACL', args: '' },
  ]);
});

void test('a create that no rebuilt artifact matches is a mismatch, never a guess', () => {
  const artifacts = [
    { name: 'CleartextACL', source: 'pkg/src/cleartext/CleartextACL.sol', bytecode: `0x${IMPL_CODE}` },
  ];
  const creates = [
    { contract: 'CleartextACL', address: '0x03', initCode: '6080604052cc' },
    { contract: 'Unknown', address: '0x04', initCode: IMPL_CODE },
  ];
  const { targets, mismatches } = matchCreates(creates, artifacts);
  assert.deepEqual(targets, []);
  assert.equal(mismatches.length, 2);
  assert.match(mismatches[0] ?? '', /CleartextACL at 0x03/);
  assert.match(mismatches[1] ?? '', /Unknown at 0x04/);
});

void test('an explorer list is validated', () => {
  assert.deepEqual(
    parseExplorers(
      [{ kind: 'etherscan' }, { kind: 'blockscout', url: 'https://eth-hoodi.blockscout.com/api/' }],
      'chain 560048',
    ),
    [
      { kind: 'etherscan', url: null },
      { kind: 'blockscout', url: 'https://eth-hoodi.blockscout.com/api/' },
    ],
  );
  // No url: the central Blockscout API, which serves the chain by its id.
  assert.deepEqual(parseExplorers([{ kind: 'blockscout' }], 'chain 560048'), [{ kind: 'blockscout', url: null }]);
  assert.deepEqual(parseExplorers(undefined, 'chain 1'), []);
  assert.throws(() => parseExplorers([{ kind: 'sourcify' }], 'chain 1'), /kind/);
  assert.throws(() => parseExplorers([{ kind: 'blockscout', url: 'http://x/api/' }], 'chain 1'), /https/);
  assert.throws(() => parseExplorers([{ kind: 'blockscout', url: 'https://x/' }], 'chain 1'), /\/api\//);
  assert.throws(() => parseExplorers([{ kind: 'etherscan', url: 'https://x/api/' }], 'chain 1'), /url/);
  assert.throws(() => parseExplorers([{ kind: 'etherscan' }, { kind: 'etherscan' }], 'chain 1'), /twice/);
  assert.throws(() => parseExplorers({ kind: 'etherscan' }, 'chain 1'), /array/);
});

void test('Hoodi publishes on Etherscan and on the central Blockscout API', () => {
  assert.deepEqual(loadExplorers('560048'), [
    { kind: 'etherscan', url: null },
    { kind: 'blockscout', url: null },
  ]);
});

void test('each explorer reads its own key, and a per-instance Blockscout needs none', () => {
  assert.equal(explorerKeyVariable({ kind: 'etherscan', url: null }), 'ETHERSCAN_API_KEY');
  assert.equal(explorerKeyVariable({ kind: 'blockscout', url: null }), 'FHEVM_BLOCKSCOUT_API_KEY');
  assert.equal(explorerKeyVariable({ kind: 'blockscout', url: 'https://eth-hoodi.blockscout.com/api/' }), null);
});

void test('the central Blockscout API is reached by the chain id', () => {
  const target = {
    contract: 'CleartextACL',
    address: '0x03',
    id: 'pkg/src/cleartext/CleartextACL.sol:CleartextACL',
    args: '',
  };
  const args = verifyContractArgs(target, { kind: 'blockscout', url: null }, '560048');
  assert.equal(args[args.indexOf('--verifier-url') + 1], 'https://api.blockscout.com/v2/api?chain_id=560048');
  assert.ok(!args.some((a) => a.includes('api-key') || a.includes('proapi')), 'the key travels in the environment');
});

void test('forge verify-contract gets the target, its explorer, and never the API key', () => {
  const target = {
    contract: 'ERC1967Proxy',
    address: '0x01',
    id: 'pkg/src/erc1967/ERC1967Proxy.sol:ERC1967Proxy',
    args: ARGS_A,
  };
  const etherscan = verifyContractArgs(target, { kind: 'etherscan', url: null }, '560048');
  assert.deepEqual(etherscan.slice(0, 3), ['verify-contract', '0x01', 'pkg/src/erc1967/ERC1967Proxy.sol:ERC1967Proxy']);
  assert.ok(etherscan.includes('--skip-is-verified-check'));
  assert.deepEqual(etherscan.slice(etherscan.indexOf('--verifier'), etherscan.indexOf('--verifier') + 2), [
    '--verifier',
    'etherscan',
  ]);
  assert.deepEqual(etherscan.slice(etherscan.indexOf('--chain'), etherscan.indexOf('--chain') + 2), [
    '--chain',
    '560048',
  ]);
  assert.equal(etherscan[etherscan.indexOf('--constructor-args') + 1], `0x${ARGS_A}`);
  assert.ok(
    !etherscan.some((a) => a.includes('api-key')),
    'the key travels in ETHERSCAN_API_KEY, never on the command line',
  );

  const blockscout = verifyContractArgs(
    { ...target, args: '' },
    { kind: 'blockscout', url: 'https://eth-hoodi.blockscout.com/api/' },
    '560048',
  );
  assert.deepEqual(blockscout.slice(blockscout.indexOf('--verifier'), blockscout.indexOf('--verifier') + 4), [
    '--verifier',
    'blockscout',
    '--verifier-url',
    'https://eth-hoodi.blockscout.com/api/',
  ]);
  assert.ok(!blockscout.includes('--constructor-args'), 'no arguments, no flag');
  // forge's own polling (--watch) spends the free rate limit of an explorer: the stage reads the status itself.
  assert.ok(!etherscan.includes('--watch') && !blockscout.includes('--watch'));
});

// What forge prints when Blockscout refuses a submission: the whole payload, every source file, then the reason.
const RATE_LIMITED = [
  'Submitting verification for [pkg/src/contracts/immutable/PauserSet.sol:PauserSet] 0x4E84bAbe15803CC04b2B55428267c6dd8788C0f2.',
  'Error: Failed to submit contract verification, payload:',
  `{"contractaddress":"0x4e84","sourceCode":"${'x'.repeat(50_000)}","codeformat":"solidity-standard-json-input"}`,
  '',
  'Context:',
  '- Received error response: status=0,message=Too many requests. Increase limits now at https://dev.blockscout.com, result=None',
].join('\n');

void test('a refused submission is reported by its reason, never by its payload', () => {
  assert.equal(submissionFailure(RATE_LIMITED), 'Too many requests. Increase limits now at https://dev.blockscout.com');
  assert.equal(submissionFailure('Response: `NOTOK`\nDetails: `Fail - Unable to verify`'), 'Fail - Unable to verify');
  const unknown = submissionFailure(`Error: something else\n${'y'.repeat(10_000)}`);
  assert.ok(unknown.length <= 200, 'an unknown failure is cut short, never dumped');
  assert.ok(unknown.startsWith('Error: something else'));
});

void test('a rate limit is recognised, so the stage backs off instead of failing', () => {
  assert.equal(isRateLimited(RATE_LIMITED), true);
  assert.equal(isRateLimited('Error: Received error response: status=0,message=Max rate limit reached'), true);
  assert.equal(isRateLimited('Response: `NOTOK`\nDetails: `Fail - Unable to verify`'), false);
});

void test('one explorer failing fails neither the other explorer nor the deploy', () => {
  const results: ExplorerResult[] = [
    { explorer: 'etherscan', verified: ['0x01', '0x02'], failed: [], skipped: null },
    { explorer: 'blockscout', verified: ['0x01'], failed: ['0x02'], skipped: null },
  ];
  const inAll = explorersOutcome(results, 'all');
  assert.equal(inAll.exitCode, 0);
  assert.deepEqual(inAll.complete, ['etherscan']);
  assert.deepEqual(inAll.incomplete, ['blockscout']);

  const alone = explorersOutcome(results, 'stage');
  assert.equal(alone.exitCode, 1, 'run on its own, the stage says that something is missing');
  assert.deepEqual(alone.complete, ['etherscan']);

  const skipped = explorersOutcome(
    [{ explorer: 'etherscan', verified: [], failed: [], skipped: 'ETHERSCAN_API_KEY is not set' }],
    'stage',
  );
  assert.equal(skipped.exitCode, 1);
  assert.deepEqual(skipped.incomplete, ['etherscan']);
  assert.equal(explorersOutcome([], 'stage').exitCode, 0, 'a chain with no explorer has nothing to publish');
});

void test('deploy-cli lists the explorers stage', () => {
  const cli = join(import.meta.dirname, '..', 'create2-deploy', 'deploy-cli');
  const r = spawnSync(cli, ['--help'], { encoding: 'utf8' });
  assert.match(`${r.stdout}${r.stderr}`, /explorers\s+publish the source/);
});
