# Changelog

## 0.14.2

Maintenance release of generation v14. No host contract changes: deployed addresses and bytecode are identical to
0.14.1. No API change.

### `@fhevm/host-contracts-cleartext@0.14.2`

- No contract changes. The version follows the other packages.

### `@fhevm/hardhat-plugin-v3@0.14.2`

- No changes. Runs on `@fhevm/host-contracts-cleartext@0.14.2`.

### `@fhevm/forge@0.14.2`

- The package ships a `foundry.toml` that maps `@fhevm/forge/` to its `src/`. With forge install or Soldeer, Forge
  reads it and maps `@fhevm/forge/` by itself: a project needs no `@fhevm/forge/` line in `remappings.txt`. A project
  that installs with npm keeps its line.
- Also published on Soldeer, as `@fhevm-forge`: `forge soldeer install @fhevm-forge~0.14.2`.
- The doc installs with Soldeer, forge install or npm. With forge install, it no longer writes a `remappings.txt`,
  uses no repository alias, and keeps the `forge-std` that `forge init` installs. The changelog of `@fhevm/forge`:
  [foundry/forge-fhevm-std/docs/changelog.md](foundry/forge-fhevm-std/docs/changelog.md).

### Unchanged

- `@fhevm/solidity` `^0.14.9`, `encrypted-types` `^0.0.4`, `forge-std` 1.11.0, solc 0.8.24, EVM `cancun`.

### Npmjs

- https://www.npmjs.com/package/@fhevm/forge/v/0.14.2
- https://www.npmjs.com/package/@fhevm/host-contracts-cleartext/v/0.14.2
- https://www.npmjs.com/package/@fhevm/hardhat-plugin-v3/v/0.14.2

## 0.14.1

Maintenance release of generation v14. No host contract changes: deployed addresses and bytecode are identical to
0.14.0.

### `@fhevm/host-contracts-cleartext@0.14.1`

- No contract changes. The version follows the other packages.

### `@fhevm/hardhat-plugin-v3@0.14.1`

- Peer dependency `@fhevm/sdk` moves from `^0.14.4` to `^0.14.9`.
- Runs on `@fhevm/host-contracts-cleartext@0.14.1`.

### `@fhevm/forge@0.14.1`

- **Breaking:** `setFhevmChain` reverts when `kmsGeneration` breaks the rule of its group: only Ethereum (group
  `mainnet`) and Sepolia (group `testnet`) have one; every other chain of the group must leave it at the zero address.
- `DebugZamaConfig.sol` follows `@fhevm/solidity` 0.14.9: on BSC (56) and BSC Testnet (97), a contract built in the
  `fhevm-debug` profile gets the addresses of the real stack of the chain, no longer the local cleartext stack. Adds
  `ZamaBscConfig`.
- On a fork, the HCU allowlist of `HCULimit` is off, as on the in-memory stack: a test that expected
  `CallerNotAllowlisted` on a fork no longer gets the revert.
- A fork of a chain on a newer protocol is accepted: `fhevm.createSelectFork` runs a self-check, logs one
  `FUTURE PROTOCOL` warning and the test goes on. In 0.14.0 it reverted.
- New public files for the host contracts and the errors a test names in `vm.expectRevert`:
  `interfaces/IACL.sol`, `interfaces/IInputVerifier.sol`, `interfaces/IHCULimit.sol`, `interfaces/IFHEVMExecutor.sol`
  and `ICleartextErrors.sol`. Each replaces an import of `_host/`, which still compiles but is not supported.
- New: `getFhevmCoprocessorConfigOf(contractAddress)`. Deprecated: `getCoprocessorConfig`.
- The doc installs `@fhevm/solidity` `^0.14.9` (was `^0.13.4`). The changelog of `@fhevm/forge`, with the code before
  and after for each change:
  [foundry/forge-fhevm-std/docs/changelog.md](foundry/forge-fhevm-std/docs/changelog.md).

### Unchanged

- `encrypted-types` `^0.0.4`, `forge-std` 1.11.0, solc 0.8.24, EVM `cancun`.

### Npmjs

- https://www.npmjs.com/package/@fhevm/forge/v/0.14.1
- https://www.npmjs.com/package/@fhevm/host-contracts-cleartext/v/0.14.1
- https://www.npmjs.com/package/@fhevm/hardhat-plugin-v3/v/0.14.1

## 0.14.0

Generation v14 of the FHEVM protocol. The three packages share one version; the minor number is the protocol
generation, so pin with a caret (`^0.14.0`).

### `@fhevm/host-contracts-cleartext@0.14.0`

- Host contracts vendored from fhevm v0.14.7, as deployed.
- Contract versions: `ACL v0.5.0`, `FHEVMExecutor v0.6.0`, `HCULimit v0.5.0`, `KMSVerifier v0.4.0`,
  `KMSGeneration v0.2.0`, `ProtocolConfig v0.2.0`, `CleartextArithmetic v0.5.0`.
- New FHE operator `FheMulDiv`, executed by the cleartext stack.
- `CleartextKMSVerifier`: adds `userDecryptV1`, `userDecryptV2` and `delegatedUserDecryptV1`, with extra-data checks.
- `CleartextKMSVerifier`: new errors `CleartextErrorInvalidKmsContext`, `CleartextErrorInvalidKmsEpoch`,
  `CleartextErrorUserAddressIsVerifyingContract`.
- KMS context rotation now has three phases. New exports: `rotateKmsContext`, `confirmKmsContextCreation`,
  `reachKmsContextCreationQuorum`, `epochActivationDigests`, `confirmEpochActivation`, `destroyKmsEpoch`.
- New types: `KmsNodeParams`, `PcrValues`, `KeyDigest`, `EpochActivationAttestation`, `EpochActivationDigests`,
  `KmsEpochActivator`.
- **Breaking:** `defineNewKmsContext` is replaced by `defineNewKmsContextAndEpoch`.
- **Breaking:** `updateV12ToV13` is replaced by `updateV13ToV14`, `FhevmAddressesV12` by `FhevmAddressesV13`, and
  `UpdateV12ToV13MigrationConfig` by `UpdateV13ToV14MigrationConfig`.
- **Breaking:** `CleartextArithmetic.reinitializeV2` is replaced by `reinitializeV3`.

### `@fhevm/hardhat-plugin-v3@0.14.0`

- **Breaking:** peer dependency `@fhevm/sdk` moves from `^0.13.8` to `^0.14.4`.
- Runs on `@fhevm/host-contracts-cleartext@0.14.0`.
- Chains: adds BNB Smart Chain mainnet (`bsc`, chain 56) to the `mainnet` group, and BNB Smart Chain testnet
  (`bsc_testnet`, chain 97) to the `testnet` group.
- HCU accounting prices the new `FheMulDiv` operator.
- Fix: a user-decryption permit starts 3 seconds in the past by default, so a node whose latest block is a second or
  two old no longer rejects the permit.

### `@fhevm/forge@0.14.0`

- Runs on the v14 cleartext stack.
- A fork accepts the host contracts of both generations, as `ACL v0.4.0` and `ACL v0.5.0`.
- Chains: adds BNB Smart Chain mainnet (`bnb_smart_chain`, chain 56) to the `mainnet` group, and BNB Smart Chain
  testnet (`bnb_smart_chain_testnet`, chain 97) to the `testnet` group. The default group of
  `bnb_smart_chain_testnet` is now `testnet`. A test that registered chain 56 or 97 in that group under another alias
  with `setFhevmChain` now reverts.
- New: `fhevm.hasProtocol()`.
- **Breaking:** `fhevm` is a member that a test inherits from `TestFhevm`.
  `import {fhevm} from "@fhevm/forge/FhevmVm.sol";` no longer compiles: delete the import.
- **Breaking:** the type of `fhevm` is `IFhevm`. It keeps the chain forms of `createSelectFork` and `createFork`,
  `selectFork`, `rollFork`, `activeFork`, `isForked`, `protocol`, `snapshotState`, `revertToState`, `setAnvilMirror`
  and `anvilMirror`. Every other function is removed, the URL forms of `createSelectFork` and `createFork` included.
- **Breaking:** `FhevmHCUMeter` and `FhevmProtocolConfig` are imported from `@fhevm/forge/IFhevm.sol`.
- **Breaking:** `FhevmVm.sol`, `LibEncryptedTypes.sol`, `LibFhevmFail.sol`, `LibFhevmProtocol.sol` and
  `LibFhevmVersion.sol` moved to `_private/`. The folders `_private/` and `_host/` are internal and not supported.
- **Breaking:** `setFhevmChain` reverts when `kmsGeneration` breaks the rule of its group: only the canonical chain of
  a group has one (Ethereum for group `mainnet`, Sepolia for group `testnet`).
- The handle parameter of `decrypt`, `decryptPublic`, `decryptPublicWithSignatures` and `Plaintexts.plaintext` is
  renamed from `value` to `handle`. No call changes.
- Documentation: an API reference with a tested example for each element, guides, concepts, and a changelog, with
  the code before and after for each break:
  [foundry/forge-fhevm-std/docs/changelog.md](foundry/forge-fhevm-std/docs/changelog.md).

### Unchanged

- `@fhevm/solidity` `^0.13.4`, `encrypted-types` `^0.0.4`, `forge-std` 1.11.0, solc 0.8.24, EVM `cancun`.

### Npmjs

- https://www.npmjs.com/package/@fhevm/forge/v/0.14.0
- https://www.npmjs.com/package/@fhevm/host-contracts-cleartext/v/0.14.0
- https://www.npmjs.com/package/@fhevm/hardhat-plugin-v3/v/0.14.0

## 0.13.1

Maintenance release. No contract or bytecode changes: deployed addresses and behavior are identical to 0.13.0.

### `@fhevm/hardhat-plugin-v3@0.13.1`

- **Requires `@fhevm/sdk` ^0.13.8** (peer dependency, was ^0.13.4). Upgrade `@fhevm/sdk` alongside the plugin.
- **Requires Node.js >= 22.23.4** (was >= 22).
- Depends on `@fhevm/host-contracts-cleartext` ^0.13.1 (was ^0.13.0).
- HCU accounting no longer maps `fheMulDiv` to an event: the v13 executor never emits one, so nothing was ever priced
  through it. No change in measured costs.
- README: install instructions target the stable release: `npm install --save-dev @fhevm/hardhat-plugin-v3`.

### `@fhevm/host-contracts-cleartext@0.13.1`

- No functional changes: documentation updates only. Contract bytecode is unchanged.

### `@fhevm/forge@0.13.1`

- `StdFhevmVersion.VERSION` is now `"0.13.1"`. No other changes. The embedded host bytecode is unchanged.

### Upgrade

```sh
npm install --save-dev @fhevm/hardhat-plugin-v3@^0.13.1 @fhevm/sdk@^0.13.8
```

### Npmjs

- https://www.npmjs.com/package/@fhevm/forge/v/0.13.1
- https://www.npmjs.com/package/@fhevm/host-contracts-cleartext/v/0.13.1
- https://www.npmjs.com/package/@fhevm/hardhat-plugin-v3/v/0.13.1

## 0.13.0 (first stable release of generation v13)

A full rewrite of the FHEVM mock stack, and the step from `0.4.x`. All published packages share one version, and the
**minor number is the protocol generation**: pin with a caret (`^0.13.0`) to stay on this generation. The version
jumps from `0.4.x` to `0.13.x` to track the protocol generation; it is not 9 minors' worth of features.

### `@fhevm/host-contracts-cleartext@0.13.0` — new package, generation v13

- The full host address set, at the same addresses and behind the same interfaces as the production stack: `ACL`,
  `FHEVMExecutor`, `KMSVerifier`, `InputVerifier`, `HCULimit`, `ProtocolConfig`, `KMSGeneration`. Five are cleartext
  replacements (`CleartextACL`, `CleartextFHEVMExecutor`, `CleartextKMSVerifier`, `CleartextInputVerifier`,
  `CleartextHCULimit`); the rest are the unmodified host contracts.
- `CleartextHCULimit` behaves exactly like `HCULimit` and adds `IS_CLEARTEXT = true`, so a cleartext stack can be told
  apart from a production one. Its ABI, template and TypeScript artifact are `CleartextHCULimit.json` / `.ts`.
- Two cleartext-only contracts behind them: `CleartextArithmetic`, which computes the FHE operations on plaintext
  values, and `CleartextDB`, the shared store the results live in. `CleartextDB.has(handle)` and
  `CleartextFHEVMExecutor.hasPlaintext(...)` tell whether a handle has a value.
- `CleartextKMSVerifier` reverts with `PublicKeyTooShort` and `MalformedSignature`.
- Ships generated ABIs, TypeScript deploy, upgrade and address helpers (ESM + CJS), Solidity templates for the Hardhat
  plugins, and Foundry support files.
- Replaces the runtime mocking of `@fhevm/host-contracts` that the old plugin did through `@fhevm/mock-utils`.

### `@fhevm/hardhat-plugin-v3@0.13.0` — new package, Hardhat 3

- A new plugin for Hardhat 3, peering on `hardhat@^3`, `viem` and `@fhevm/sdk`, and running on
  `@fhevm/host-contracts-cleartext`.
- The FHEVM API lives on the network connection, not on `hre`: `const { fhevm } = await network.connect();`.
- Surface: `fhevm.helpers` (`encrypt*`, `decrypt*`, `decryptPublic*`), `fhevm.cleartextDb` for ACL-bypassing reads in
  tests, and `fhevm.client` for the raw `@fhevm/sdk` client.

### `@fhevm/forge@0.13.0` — new package, Foundry

- A new standard library for [Forge](https://getfoundry.sh) that works alongside `forge-std`. You can encrypt inputs,
  call your contract and decrypt the result inside a normal `forge test`, with no node to start and no mocks to set up.
- Inherit `StdFhevm` in your test contract: it deploys the local cleartext stack when the contract is constructed. Main
  modules: `StdFhevmEncrypt`, `StdFhevmDecrypt` (user decryption with signed permits), `StdFhevmDecryptPublic`,
  `StdFhevmCheats`, `StdFhevmChains`, plus `EncryptedInput`, `Plaintexts` and `TypedValue`.
- Runs in memory, on a fresh `anvil`, against a remote node that already runs the cleartext stack, on a chain with no
  FHEVM protocol, and against Sepolia or mainnet forks (`forge test --fork-url`).
- HCU metering: set caps and read how many HCUs a call used.
- The package contains Solidity only (`exports` maps `./src/*`). It depends on `encrypted-types@^0.0.4`, and you need
  `forge-std` and `@fhevm/solidity` next to it. Remap it with `@fhevm/forge/=node_modules/@fhevm/forge/src/`.
- The README has a quickstart, how the library works, one section for each place the tests can run, and a
  troubleshooting section.

### Breaking

- **Breaking:** `@fhevm/hardhat-plugin` (Hardhat 2) is deprecated in favor of `@fhevm/hardhat-plugin-v3`, and has no
  `0.13.0`. Move to Hardhat 3 and `@fhevm/hardhat-plugin-v3` to run on generation v13.
- **Breaking:** `@fhevm/mock-utils` is gone: the cleartext behaviour lives in the on-chain contracts of
  `@fhevm/host-contracts-cleartext`.
- **Breaking:** every package requires the `0.13` generation of the others; mixing with `0.12` or `0.4.x` artifacts is
  not supported.

### Npmjs

- https://www.npmjs.com/package/@fhevm/forge/v/0.13.0
- https://www.npmjs.com/package/@fhevm/host-contracts-cleartext/v/0.13.0
- https://www.npmjs.com/package/@fhevm/hardhat-plugin-v3/v/0.13.0
