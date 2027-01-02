import type { ContractSelector } from '../../guardrails/solidity-lint/rules.mts';
import type { SolidityLintConfig } from '../../guardrails/solidity-lint/check.mts';

/** The contracts that take the place of a protocol contract, behind its proxy. */
const replacements: ContractSelector = {
  files: /^pkg\/src\/cleartext\//,
  extendsFrom: /^pkg\/src\/contracts\/\w+\.sol$/,
};

export default {
  checks: [
    {
      name: 'replacement-declares-no-state',
      rule: 'no-state-variable',
      options: { contracts: replacements },
      why:
        'The contract runs on the storage of the proxy of a protocol contract. A variable of its own can overwrite ' +
        'what that contract stores, now or after an upgrade.',
      exceptions: [
        {
          reason:
            'Only Forge tests use this contract, never a chain. The protocol contract keeps its state in a namespace, ' +
            'so these first slots are free.',
          elements: [
            'CleartextForgeHCULimit.lastTransactionHCU',
            'CleartextForgeHCULimit.maxHandleHCU',
            'CleartextForgeHCULimit._hcuOf',
          ],
        },
      ],
    },
    {
      name: 'replacement-runs-protocol-code',
      rule: 'override-calls-super',
      options: { contracts: replacements },
      why:
        'Without `super`, the checks of the protocol contract do not run: the tests of a user pass, and their contract ' +
        'fails on a real chain.',
    },
    {
      name: 'write-checks-its-caller',
      rule: 'required-modifier',
      options: {
        functions: {
          files: /^pkg\/src\/(?:cleartext|upgrade)\//,
          visibility: ['public', 'external'],
          stateMutability: ['nonpayable', 'payable'],
        },
        modifiers: ['onlyACLOwner', 'onlyFromEmptyProxy', 'onlyOwner', 'onlyRecorder', 'onlyWriter'],
      },
      why:
        'On a shared chain, anyone can call a public function. Without a check of the caller, a stranger can change ' +
        'the values and the rights of every user.',
      exceptions: [
        {
          reason: 'Any user may call it: `super` runs the checks of the protocol contract.',
          elements: [
            'CleartextFHEVMExecutor.cast(bytes32,enum FheType)',
            'CleartextFHEVMExecutor.trivialEncrypt(uint256,enum FheType)',
            'CleartextFHEVMExecutor.verifyInput(bytes32,address,bytes,enum FheType)',
            'CleartextForgeACL.allow(bytes32,address)',
            'CleartextForgeACL.allowForDecryption(bytes32[])',
            'CleartextForgeACL.allowTransient(bytes32,address)',
            'CleartextForgeFHEVMExecutor.cast(bytes32,enum FheType)',
            'CleartextForgeFHEVMExecutor.trivialEncrypt(uint256,enum FheType)',
            'CleartextForgeFHEVMExecutor.verifyInput(bytes32,address,bytes,enum FheType)',
          ],
        },
      ],
    },
    {
      name: 'upgrade-checks-its-caller',
      rule: 'required-modifier',
      options: {
        functions: {
          files: /^pkg\/src\/cleartext\//,
          names: /^_authorizeUpgrade$/,
        },
        modifiers: ['onlyACLOwner'],
      },
      why: 'This function is the only check before an upgrade. Without it, anyone can replace the code of the contract.',
    },
    {
      name: 'implementation-is-locked',
      rule: 'constructor-calls',
      options: {
        contracts: {
          files: /^pkg\/src\/cleartext\//,
          extendsFrom: /\/UUPSUpgradeable\.sol$/,
        },
        function: '_disableInitializers',
      },
      why:
        'Users call the proxy, but the contract behind it has its own address too. Without this call, anyone can ' +
        'initialize it there.',
    },
    {
      name: 'storage-is-where-its-name-says',
      rule: 'storage-location',
      options: { contracts: { files: /^pkg\/src\/cleartext\// } },
      why:
        'The address of this storage is written by hand. With a wrong or a copied one, two contracts behind the same ' +
        'proxy can overwrite the data of each other.',
    },
    {
      name: 'cleartext-contract-says-so',
      rule: 'required-constant',
      options: {
        contracts: {
          files: /^pkg\/src\/cleartext\//,
          names: /^Cleartext/,
        },
        constant: 'IS_CLEARTEXT',
      },
      why: 'Callers read this constant to tell a cleartext stack from a production one.',
    },
    {
      name: 'shared-code-stands-alone',
      rule: 'import-boundary',
      options: {
        files: /^pkg\/src\/cleartext\/shared\//,
        allowed: /^pkg\/src\/(?:cleartext\/shared\/|contracts\/shared\/FheType\.sol$)/,
      },
      why:
        'This folder is copied into another package, where the rest of the sources is absent. It is also compiled ' +
        'into deployed contracts, so it must not reach the cheatcodes of Forge.',
    },
    {
      name: 'forge-payload-stands-alone',
      rule: 'import-boundary',
      profile: 'forgefhevmcore',
      options: {
        files: /^pkg\/forge\/src\//,
        allowed: /^pkg\/forge\/src\//,
      },
      why:
        'This folder is copied into another package, where the rest of the sources is absent. It reaches the ' +
        'cheatcodes through its own interface, so that users keep their own version of forge-std.',
    },
  ],
} satisfies SolidityLintConfig;
