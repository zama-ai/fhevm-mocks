import type { FunctionSelector } from '../../guardrails/solidity-lint/rules.mts';
import type { Exception, SolidityLintConfig } from '../../guardrails/solidity-lint/check.mts';

/** The functions that a test may call: those of the public mixins, without the hooks, whose name starts with `_`. */
const entries: FunctionSelector = {
  files: /^pkg\/src\/StdFhevm\w*\.sol$/,
  names: /^[^_]/,
  visibility: ['public', 'external', 'internal'],
};

const _notDecided = (elements: readonly string[]): Exception => ({
  reason: 'It was there before the check, and nobody has decided yet if it stays. Add nothing to this list.',
  elements,
});

export default {
  checks: [
    {
      name: 'entry-is-internal',
      rule: 'function-visibility',
      options: {
        functions: entries,
        allowed: ['internal'],
      },
      why: 'A test inherits these functions. One that is public or external would also enter the ABI of every test.',
    },
    {
      name: 'underscore-is-private',
      rule: 'underscore-is-private',
      options: { functions: { files: entries.files } },
      why: 'The `_` tells users that a function is not for them, but they can still call it unless it is private.',
    },
    {
      name: 'setup-can-be-overridden',
      rule: 'function-shape',
      options: {
        functions: {
          files: /^pkg\/src\/TestFhevm\.sol$/,
          names: /^setUp$/,
        },
        visibility: 'public',
        virtual: true,
        emptyBody: true,
      },
      why: 'A test overrides `setUp` and may call `super.setUp()` or not, as with forge-std. Both must work.',
    },
    {
      name: 'no-stack-address',
      rule: 'parameter-name',
      options: {
        functions: entries,
        type: /^address$/,
        name: /^(?:contractAddress|userAddress|delegatorAddress|value|a|clear)$/,
      },
      why:
        'A test names a stack by its chain, never by the address of a protocol contract. An address is the one of the ' +
        'dApp contract or of a user, or a clear value. Add a name here only for one of these.',
    },
    {
      name: 'encrypted-number-is-named-value',
      rule: 'parameter-name',
      options: {
        functions: {
          ...entries,
          names: /^encrypt/,
        },
        type: /^(?:uint\d+|bool)$/,
        name: /^value$/,
      },
      why: 'Functions that do the same job take the same names: a user can then write `{value: 1}` with any of them.',
    },
    {
      name: 'argument-error-names-its-owner',
      rule: 'require-message',
      options: {
        functions: { files: entries.files },
        format: (contractName: string) =>
          contractName === 'StdFhevmChains' ? /^StdFhevmChains \w+\(.*\): / : /^StdFhevm: /,
      },
      why: 'The message appears in the test of a user, among others: its first words say who refused the argument.',
    },
    {
      name: 'encrypted-parameter-is-named-handle',
      rule: 'parameter-name',
      options: {
        functions: entries,
        type: /^(?:e(?:bool|address|uint\d+)|externalE\w+)$/,
        name: /^handle$/,
      },
      why: 'Functions that do the same job take the same names: a user can then write `{handle: x}` with any of them.',
      exceptions: [
        _notDecided([
          'StdFhevmCheatsSafe.plaintextOf(ebool) value',
          'StdFhevmCheatsSafe.plaintextOf(euint8) value',
          'StdFhevmCheatsSafe.plaintextOf(euint16) value',
          'StdFhevmCheatsSafe.plaintextOf(euint32) value',
          'StdFhevmCheatsSafe.plaintextOf(euint64) value',
          'StdFhevmCheatsSafe.plaintextOf(euint128) value',
          'StdFhevmCheatsSafe.plaintextOf(euint256) value',
          'StdFhevmCheatsSafe.plaintextOf(eaddress) value',
          'StdFhevmCheatsSafe.hasPlaintext(ebool) value',
          'StdFhevmCheatsSafe.hasPlaintext(euint8) value',
          'StdFhevmCheatsSafe.hasPlaintext(euint16) value',
          'StdFhevmCheatsSafe.hasPlaintext(euint32) value',
          'StdFhevmCheatsSafe.hasPlaintext(euint64) value',
          'StdFhevmCheatsSafe.hasPlaintext(euint128) value',
          'StdFhevmCheatsSafe.hasPlaintext(euint256) value',
          'StdFhevmCheatsSafe.hasPlaintext(eaddress) value',
          'StdFhevmCheatsSafe.tryPlaintextOf(ebool) value',
          'StdFhevmCheatsSafe.tryPlaintextOf(euint8) value',
          'StdFhevmCheatsSafe.tryPlaintextOf(euint16) value',
          'StdFhevmCheatsSafe.tryPlaintextOf(euint32) value',
          'StdFhevmCheatsSafe.tryPlaintextOf(euint64) value',
          'StdFhevmCheatsSafe.tryPlaintextOf(euint128) value',
          'StdFhevmCheatsSafe.tryPlaintextOf(euint256) value',
          'StdFhevmCheatsSafe.tryPlaintextOf(eaddress) value',
          'StdFhevmCheatsSafe.forkUnknown(ebool,bool) value',
          'StdFhevmCheatsSafe.forkUnknown(euint8,uint8) value',
          'StdFhevmCheatsSafe.forkUnknown(euint16,uint16) value',
          'StdFhevmCheatsSafe.forkUnknown(euint32,uint32) value',
          'StdFhevmCheatsSafe.forkUnknown(euint64,uint64) value',
          'StdFhevmCheatsSafe.forkUnknown(euint128,uint128) value',
          'StdFhevmCheatsSafe.forkUnknown(euint256,uint256) value',
          'StdFhevmCheatsSafe.forkUnknown(eaddress,address) value',
          'StdFhevmCheatsSafe.resetForkUnknown(ebool) value',
          'StdFhevmCheatsSafe.resetForkUnknown(euint8) value',
          'StdFhevmCheatsSafe.resetForkUnknown(euint16) value',
          'StdFhevmCheatsSafe.resetForkUnknown(euint32) value',
          'StdFhevmCheatsSafe.resetForkUnknown(euint64) value',
          'StdFhevmCheatsSafe.resetForkUnknown(euint128) value',
          'StdFhevmCheatsSafe.resetForkUnknown(euint256) value',
          'StdFhevmCheatsSafe.resetForkUnknown(eaddress) value',
          'StdFhevmCheatsSafe.getHCU(ebool) value',
          'StdFhevmCheatsSafe.getHCU(euint8) value',
          'StdFhevmCheatsSafe.getHCU(euint16) value',
          'StdFhevmCheatsSafe.getHCU(euint32) value',
          'StdFhevmCheatsSafe.getHCU(euint64) value',
          'StdFhevmCheatsSafe.getHCU(euint128) value',
          'StdFhevmCheatsSafe.getHCU(euint256) value',
          'StdFhevmCheatsSafe.getHCU(eaddress) value',
        ]),
      ],
    },
    {
      name: 'no-untyped-handle',
      rule: 'forbidden-type',
      options: {
        functions: {
          ...entries,
          names: /^(?!_|toE|toExternalE)/,
        },
        type: /^bytes32(?:\[\])?$/,
      },
      why:
        'A raw `bytes32` does not say the type of its value, so the compiler cannot refuse a wrong one. Only the ' +
        'converters `toE…` and `toExternalE…` take one, because they check its type.',
      exceptions: [
        _notDecided([
          'StdFhevmDecrypt.decrypt(bytes32,bytes32,address,string)',
          'StdFhevmDecrypt.decrypt(bytes32,bytes32,bytes32,address,string)',
          'StdFhevmDecrypt.decrypt(bytes32,bytes32,bytes32,bytes32,address,string)',
          'StdFhevmDecrypt.decrypt(bytes32,bytes32,bytes32,bytes32,bytes32,address,string)',
          'StdFhevmDecrypt.decrypt(bytes32,bytes32,address,uint256)',
          'StdFhevmDecrypt.decrypt(bytes32,bytes32,bytes32,address,uint256)',
          'StdFhevmDecrypt.decrypt(bytes32,bytes32,bytes32,bytes32,address,uint256)',
          'StdFhevmDecrypt.decrypt(bytes32,bytes32,bytes32,bytes32,bytes32,address,uint256)',
          'StdFhevmDecrypt.decrypt(bytes32,bytes32,address,struct TransportKeypair,struct SignedDecryptionPermit)',
          'StdFhevmDecrypt.decrypt(bytes32,bytes32,bytes32,address,struct TransportKeypair,struct SignedDecryptionPermit)',
          'StdFhevmDecrypt.decrypt(bytes32,bytes32,bytes32,bytes32,address,struct TransportKeypair,struct SignedDecryptionPermit)',
          'StdFhevmDecrypt.decrypt(bytes32,bytes32,bytes32,bytes32,bytes32,address,struct TransportKeypair,struct SignedDecryptionPermit)',
          'StdFhevmDecrypt.decrypt(bytes32[],address,string)',
          'StdFhevmDecrypt.decrypt(bytes32[],address,uint256)',
          'StdFhevmDecrypt.decrypt(bytes32[],address,struct TransportKeypair,struct SignedDecryptionPermit)',
          'StdFhevmDecryptPublic.decryptPublic(bytes32,bytes32)',
          'StdFhevmDecryptPublic.decryptPublic(bytes32,bytes32,bytes32)',
          'StdFhevmDecryptPublic.decryptPublic(bytes32,bytes32,bytes32,bytes32)',
          'StdFhevmDecryptPublic.decryptPublic(bytes32,bytes32,bytes32,bytes32,bytes32)',
          'StdFhevmDecryptPublic.decryptPublic(bytes32[])',
          'StdFhevmDecryptPublic.decryptPublicWithSignatures(bytes32,bytes32)',
          'StdFhevmDecryptPublic.decryptPublicWithSignatures(bytes32,bytes32,bytes32)',
          'StdFhevmDecryptPublic.decryptPublicWithSignatures(bytes32,bytes32,bytes32,bytes32)',
          'StdFhevmDecryptPublic.decryptPublicWithSignatures(bytes32,bytes32,bytes32,bytes32,bytes32)',
          'StdFhevmDecryptPublic.decryptPublicWithSignatures(bytes32[])',
        ]),
      ],
    },
    {
      name: 'entry-is-unmetered',
      rule: 'required-modifier',
      options: {
        functions: {
          ...entries,
          stateMutability: ['nonpayable', 'payable'],
        },
        modifiers: ['unmetered'],
      },
      why: 'A test measures the gas of its dApp call. Without `unmetered`, the gas of our function is added to it.',
      exceptions: [
        _notDecided([
          'StdFhevm.setFhevmChain(string,struct StdFhevmChains.FhevmChainData)',
          'StdFhevmChains.getFhevmChain(string,string)',
          'StdFhevmChains.getFhevmChain(string)',
          'StdFhevmChains.defaultFhevmGroup(string)',
          'StdFhevmChains.setDefaultFhevmGroup(string,string)',
          'StdFhevmChains.getFhevmChain(string,uint256)',
          'StdFhevmChains.setFhevmChain(string,struct StdFhevmChains.FhevmChainData)',
          'StdFhevmChains.setFhevmChain(string,struct StdFhevmChains.FhevmChain)',
          'StdFhevmChains.fhevmChains()',
          'StdFhevmChains.getFhevmChains(uint256)',
          'StdFhevmChains.cleartextChain(string)',
          'StdFhevmChains.setFallbackToDefaultFhevmRpcUrls(bool)',
        ]),
      ],
    },
  ],
} satisfies SolidityLintConfig;
