# @fhevm/forge

FHEVM standard library for [Forge](https://getfoundry.sh), a companion to `forge-std`. To write FHEVM contracts,
read the **[official Zama documentation: Solidity guides](https://docs.zama.org/protocol/solidity-guides)**.

It lets you test FHEVM contracts with a plain `forge test`. You encrypt the inputs, call your contract, and
decrypt the result, all inside the test. You don't start a node or wire up mocks.

```solidity
(externalEuint32 v, bytes memory proof) = encryptUint32(5, address(counter), alice); // 1. encrypt
vm.prank(alice);
counter.increment(v, proof);                                                        // 2. call
assertEq(decryptPublic(counter.getCount()), 5);                                     // 3. decrypt
```

| directory | contents                                                      |
| --------- | ------------------------------------------------------------- |
| `src/`    | Solidity sources: the cheat-code helpers and their interfaces |

> [!IMPORTANT]
> **Official Zama documentation: <https://docs.zama.org/protocol/solidity-guides>**
>
> This README covers testing with `@fhevm/forge`. FHEVM itself (encrypted types, encrypted inputs, access
> control, decryption, contract addresses) is documented in the official Zama Protocol Solidity guides. Read them
> to write the contracts that you test here. See [§18](#18-official-zama-documentation) for the pages this README
> relies on.

## Contents

1. [How it works](#1-how-it-works)
2. [Requirements](#2-requirements)
3. [Quickstart: your first encrypted test, step by step](#3-quickstart-your-first-encrypted-test-step-by-step)
4. [Adding the library to an existing Foundry project](#4-adding-the-library-to-an-existing-foundry-project)
5. [Writing tests: encrypt, call, decrypt](#5-writing-tests-encrypt-call-decrypt)
6. [Running the tests](#6-running-the-tests)
7. [Choosing where your tests run](#7-choosing-where-your-tests-run)
8. [Run on a local `anvil` node](#8-run-on-a-local-anvil-node)
9. [Run against a remote node that already has the cleartext stack](#9-run-against-a-remote-node-that-already-has-the-cleartext-stack)
10. [Run against a chain with no FHEVM protocol (e.g. Arbitrum)](#10-run-against-a-chain-with-no-fhevm-protocol-eg-arbitrum)
11. [Run against mainnet, Sepolia, or any production FHEVM stack](#11-run-against-mainnet-sepolia-or-any-production-fhevm-stack)
12. [The `forkUnknown` problem: values the fork never computed](#12-the-forkunknown-problem-values-the-fork-never-computed)
13. [HCU metering: limits, and measuring what a call cost](#13-hcu-metering-limits-and-measuring-what-a-call-cost)
14. [`StdFhevmChains`: naming a chain](#14-stdfhevmchains-naming-a-chain)
15. [Fork mode with `forge test --fork-url`](#15-fork-mode-with-forge-test---fork-url)
16. [Tips: public RPC endpoints and Forge's parallelism](#16-tips-public-rpc-endpoints-and-forges-parallelism)
17. [Troubleshooting](#17-troubleshooting)
18. [Official Zama documentation](#18-official-zama-documentation)

## 1. How it works

On the real network, FHE computation runs off-chain on a coprocessor, and decryption goes through a KMS. You
can't reproduce either inside a unit test.

This library deploys a **cleartext FHEVM stack** instead: the ACL, the FHE executor, the input and KMS
verifiers, and the KMS. It behaves like the real protocol, including its permission checks, but keeps every
value in cleartext so a test can check what an encrypted computation produced.

- Your contract source doesn't change. It inherits `ZamaEthereumConfig` from `@fhevm/solidity` as usual.
- Your test inherits `TestFhevm` instead of forge-std's `Test`. `TestFhevm` extends `Test`, so `vm`,
  `assertEq`, `makeAddr` and the rest all still work.
- `TestFhevm`'s constructor deploys the cleartext stack before `setUp` runs, at the fixed addresses
  `ZamaEthereumConfig` already points at on chain id `31337`.
- To run against a real node or chain, fork it with `fhevm.createSelectFork(...)`, described in
  [§7](#7-choosing-where-your-tests-run).

## 2. Requirements

| tool                                   | why                                                          |
| -------------------------------------- | ------------------------------------------------------------ |
| [Foundry](https://getfoundry.sh)       | `forge` compiles and runs the tests                          |
| [Node.js](https://nodejs.org) with npm | installs this library and its Solidity dependencies, or see [§4.1](#41-without-npm-forge-install) (forge install) or [§4.2](#42-without-npm-soldeer) (Soldeer) |
| `solc` 0.8.24, EVM version `cancun`    | set in `foundry.toml`; Forge downloads the compiler for you |

This library needs the following Solidity packages. The install method you choose installs them
([§3](#3-quickstart-your-first-encrypted-test-step-by-step) and [§4](#4-adding-the-library-to-an-existing-foundry-project)
for npm, [§4.1](#41-without-npm-forge-install) for forge install, [§4.2](#42-without-npm-soldeer) for Soldeer), and
each one is reached through a remapping:

| package           | remapping prefix   | what it provides                                     |
| ----------------- | ------------------ | ---------------------------------------------------- |
| `@fhevm/solidity` | `@fhevm/solidity/` | `FHE`, the encrypted types, and `ZamaEthereumConfig` |
| `encrypted-types` | `encrypted-types/` | the `euintXX` / `externalEuintXX` types used by tests |
| `forge-std`       | `forge-std/`       | `Test`, `Vm` and the rest of forge-std               |

> **`forge-std` must be remapped exactly as `forge-std/`**, not `forge-std-1.11.0/` or any other name. The
> library imports it as `import {Vm} from "forge-std/Vm.sol";`, and any other prefix fails to compile.

## 3. Quickstart: your first encrypted test, step by step

This walkthrough builds a working project from an empty folder. At the end you'll have a confidential
counter and a test that encrypts a value, adds it on-chain, and checks the decrypted result.

### Step 1: create the project folder

```sh
mkdir hello-fhevm && cd hello-fhevm
mkdir src test
```

### Step 2: declare the dependencies (`package.json`)

<!-- generated:
{
  "name": "hello-fhevm",
  "private": true,
  "dependencies": {
    "@fhevm/forge": "^{{version}}",
    "@fhevm/solidity": "^{{solidity}}",
    "encrypted-types": "^{{encryptedTypes}}",
    "forge-std": "git+https://github.com/foundry-rs/forge-std.git#v{{forgeStd}}"
  }
}
-->

```json
{
  "name": "hello-fhevm",
  "private": true,
  "dependencies": {
    "@fhevm/forge": "^0.14.2",
    "@fhevm/solidity": "^0.14.9",
    "encrypted-types": "^0.0.4",
    "forge-std": "git+https://github.com/foundry-rs/forge-std.git#v1.11.0"
  }
}
```

`forge-std` comes from its git tag because it isn't published on npm.

### Step 3: configure Forge (`foundry.toml`)

```toml
[profile.default]
src = "src"
test = "test"
libs = []
solc_version = "0.8.24"
evm_version = "cancun"
```

- `libs = []`: every dependency lives in `node_modules` and is reached through `remappings.txt`, so Forge
  doesn't need to search a `lib/` folder.
- `evm_version = "cancun"`: the FHEVM contracts require it.

### Step 4: tell Forge where each import lives (`remappings.txt`)

```text
forge-std/=node_modules/forge-std/src/
@fhevm/forge/=node_modules/@fhevm/forge/src/
@fhevm/solidity/=node_modules/@fhevm/solidity/
encrypted-types/=node_modules/encrypted-types/
```

Each line maps an import prefix to a folder. For example, `import "@fhevm/forge/TestFhevm.sol"`
resolves to `node_modules/@fhevm/forge/src/TestFhevm.sol`.

### Step 5: write the contract (`src/Counter.sol`)

<!-- consumer-test: src/Counter.sol -->
```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

contract Counter is ZamaEthereumConfig {
    euint32 private _count;

    function getCount() external view returns (euint32) {
        return _count;
    }

    function increment(externalEuint32 inputEuint32, bytes calldata inputProof) external {
        euint32 value = FHE.fromExternal(inputEuint32, inputProof); // verify and import the encrypted input
        _count = FHE.add(_count, value);                            // add, still encrypted
        FHE.allowThis(_count);                                      // let this contract reuse _count later
        FHE.makePubliclyDecryptable(_count);                        // let anyone decrypt it
    }
}
```

This is an ordinary FHEVM contract. It contains nothing specific to testing.

### Step 6: write the test (`test/Counter.t.sol`)

<!-- consumer-test: test/Counter.t.sol -->
```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {Counter} from "../src/Counter.sol";

contract CounterTest is TestFhevm {
    Counter internal counter;
    address internal alice = makeAddr("alice");

    function setUp() public override {
        super.setUp();
        counter = new Counter();
    }

    function test_increment() public {
        // 1. Encrypt 5 as alice, for this counter. Returns the encrypted handle and its proof.
        (externalEuint32 v, bytes memory proof) = encryptUint32(5, address(counter), alice);

        // 2. Send the transaction as alice. The input was encrypted for her, so she must be the sender.
        vm.prank(alice);
        counter.increment(v, proof);

        // 3. Decrypt the result. This works because the contract called FHE.makePubliclyDecryptable.
        assertEq(decryptPublic(counter.getCount()), 5);
    }
}
```

What each part does:

| line                                        | purpose                                                                           |
| ------------------------------------------- | --------------------------------------------------------------------------------- |
| `contract CounterTest is TestFhevm`         | inherit `TestFhevm` instead of `Test`; its constructor deploys the cleartext stack |
| `super.setUp()`                             | keep this call when you override `setUp`, as you would with `Test`                |
| `encryptUint32(5, address(counter), alice)` | encrypt `5`, bound to the contract that consumes it and the user who sends it     |
| `vm.prank(alice)`                           | the input proof is only valid when `msg.sender` is the user it was encrypted for  |
| `decryptPublic(...)`                        | decrypt a handle the contract marked publicly decryptable                         |

### Step 7: install the dependencies

```sh
npm install
```

### Step 8: run the test

```sh
forge test
```

You should see:

```text
[PASS] test_increment() (gas: ...)
Suite result: ok. 1 passed; 0 failed; 0 skipped
```

## 4. Adding the library to an existing Foundry project

1. **Install the packages:**

   <!-- generated: npm install @fhevm/forge @fhevm/solidity@^{{solidity}} encrypted-types@^{{encryptedTypes}} -->

   ```sh
   npm install @fhevm/forge @fhevm/solidity@^0.14.9 encrypted-types@^0.0.4
   ```

   If `forge-std` isn't already reachable as `forge-std/`, add it too:

   <!-- generated: npm install "forge-std@git+https://github.com/foundry-rs/forge-std.git#v{{forgeStd}}" -->

   ```sh
   npm install "forge-std@git+https://github.com/foundry-rs/forge-std.git#v1.11.0"
   ```

2. **Add the remappings.** Put them in `remappings.txt`:

   ```text
   forge-std/=node_modules/forge-std/src/
   @fhevm/forge/=node_modules/@fhevm/forge/src/
   @fhevm/solidity/=node_modules/@fhevm/solidity/
   encrypted-types/=node_modules/encrypted-types/
   ```

   Or put them in `foundry.toml`:

   ```toml
   [profile.default]
   remappings = [
     "forge-std/=node_modules/forge-std/src/",
     "@fhevm/forge/=node_modules/@fhevm/forge/src/",
     "@fhevm/solidity/=node_modules/@fhevm/solidity/",
     "encrypted-types/=node_modules/encrypted-types/",
   ]
   ```

   Keep your existing `forge-std/` remapping if you already have one, as long as it uses exactly that prefix.

3. **Set the compiler options** in `foundry.toml`: `solc_version = "0.8.24"` (or later) and
   `evm_version = "cancun"`.

4. **Switch your FHE tests** from `is Test` to `is TestFhevm`, importing it from
   `@fhevm/forge/TestFhevm.sol`.

### 4.1 Without npm: forge install

In `foundry.toml`, set these keys and sections. Keep the other keys of your project:

<!-- consumer-test-forge: foundry.toml -->
<!-- generated:
[profile.default]
src = "src"
test = "test"
libs = ["lib"]
solc_version = "{{solc}}"
evm_version = "cancun"
remappings = ["@fhevm/solidity/=dependencies/@fhevm-solidity-{{solidity}}/"]

[dependencies]

[soldeer]
remappings_generate = false
-->

```toml
[profile.default]
src = "src"
test = "test"
libs = ["lib"]
solc_version = "0.8.24"
evm_version = "cancun"
remappings = ["@fhevm/solidity/=dependencies/@fhevm-solidity-0.14.9/"]

[dependencies]

[soldeer]
remappings_generate = false
```

Install the packages in this order:

<!-- generated:
forge install confidential-token-association/encrypted-types@{{encryptedTypesTag}}
forge install zama-ai/fhevm-forge@v{{version}}
forge soldeer install @fhevm-solidity~{{solidity}}
-->

```sh
forge install confidential-token-association/encrypted-types@v0.4.0
forge install zama-ai/fhevm-forge@v0.14.2
forge soldeer install @fhevm-solidity~0.14.9
```

These commands use the `forge-std` that `forge init` puts in `lib/forge-std`. If your project has no
`lib/forge-std`, install the version that this library is tested with first:

<!-- generated: forge install foundry-rs/forge-std@v{{forgeStd}} -->

```sh
forge install foundry-rs/forge-std@v1.11.0
```

Then switch your FHE tests to `TestFhevm`, as in step 4 of [§4](#4-adding-the-library-to-an-existing-foundry-project).

### 4.2 Without npm: Soldeer

[Soldeer](https://soldeer.xyz) installs each package into `dependencies/`, in a folder named after the package and
its version. On Soldeer, this library is `@fhevm-forge`.

In `foundry.toml`, set these keys and sections. Keep the other keys of your project:

<!-- consumer-test-soldeer: foundry.toml -->
<!-- generated:
[profile.default]
src = "src"
test = "test"
libs = ["dependencies"]
solc_version = "{{solc}}"
evm_version = "cancun"

[dependencies]
forge-std = "{{forgeStd}}"
"@encrypted-types" = "{{encryptedTypes}}"
"@fhevm-solidity" = "{{solidity}}"
"@fhevm-forge" = "{{version}}"

[soldeer]
remappings_generate = false
-->

```toml
[profile.default]
src = "src"
test = "test"
libs = ["dependencies"]
solc_version = "0.8.24"
evm_version = "cancun"

[dependencies]
forge-std = "1.11.0"
"@encrypted-types" = "0.0.4"
"@fhevm-solidity" = "0.14.9"
"@fhevm-forge" = "0.14.2"

[soldeer]
remappings_generate = false
```

- `libs = ["dependencies"]`: Forge reads the `foundry.toml` of `@fhevm-forge`, which remaps `@fhevm/forge/` for you.
- `remappings_generate = false`: the remappings that Soldeer writes put the version of each package in its
  prefix, and the imports don't use it.

Write `remappings.txt` for the three other packages:

<!-- consumer-test-soldeer: remappings.txt -->
<!-- generated:
forge-std/=dependencies/forge-std-{{forgeStd}}/src/
@fhevm/solidity/=dependencies/@fhevm-solidity-{{solidity}}/
encrypted-types/=dependencies/@encrypted-types-{{encryptedTypes}}/
-->

```text
forge-std/=dependencies/forge-std-1.11.0/src/
@fhevm/solidity/=dependencies/@fhevm-solidity-0.14.9/
encrypted-types/=dependencies/@encrypted-types-0.0.4/
```

Install the packages:

```sh
forge soldeer install
```

Then switch your FHE tests to `TestFhevm`, as in step 4 of [§4](#4-adding-the-library-to-an-existing-foundry-project).

## 5. Writing tests: encrypt, call, decrypt

Every FHE test has the same three steps.

### 5.1 Encrypt an input

```solidity
(externalEuint32 v, bytes memory proof) = encryptUint32(42, address(myContract), alice);
```

There is one helper per type. Each returns the `externalEXXX` handle and the `bytes` input proof, which you
pass straight to your contract.

| helper                               | encrypts  | returns                     |
| ------------------------------------ | --------- | --------------------------- |
| `encryptBool(value, contract, user)` | `bool`    | `(externalEbool, bytes)`    |
| `encryptUint8(...)`                  | `uint8`   | `(externalEuint8, bytes)`   |
| `encryptUint16(...)`                 | `uint16`  | `(externalEuint16, bytes)`  |
| `encryptUint32(...)`                 | `uint32`  | `(externalEuint32, bytes)`  |
| `encryptUint64(...)`                 | `uint64`  | `(externalEuint64, bytes)`  |
| `encryptUint128(...)`                | `uint128` | `(externalEuint128, bytes)` |
| `encryptUint256(...)`                | `uint256` | `(externalEuint256, bytes)` |
| `encryptAddress(...)`                | `address` | `(externalEaddress, bytes)` |

The two addresses matter, exactly as on the real network:

- `contract` is the contract that calls `FHE.fromExternal`.
- `user` must be `msg.sender` of that call, so `vm.prank(user)` before calling.

To pass several inputs under a single proof, use `encryptValues(...)`.

### 5.2 Call your contract

Use regular Solidity calls and forge cheats such as `vm.prank` and `vm.startPrank`. One rule: make the SDK calls
(`encryptXXX`, `decryptXXX`, `plaintextOf`) before you arm `vm.prank` or `vm.expectRevert`. These cheats apply to the
next call only, and an SDK function makes calls of its own, which would take the cheat.

### 5.3 Read the result

Choose a helper based on what your contract allows:

| helper                               | use it when                                                                    | checks permissions? |
| ------------------------------------ | ------------------------------------------------------------------------------ | ------------------- |
| `decryptPublic(handle)`              | the contract called `FHE.makePubliclyDecryptable(handle)`                      | yes                 |
| `decrypt(handle, contract, userKey)` | the contract called `FHE.allow(handle, user)`: user decryption, as in a dApp UI | yes                 |
| `decrypt(handle, contract, "alice")` | same, naming the user by their `makeAddr` label instead of a private key       | yes                 |
| `plaintextOf(handle)`                | you only want to check the arithmetic, whatever the permissions                | no                  |
| `hasPlaintext(handle)`               | you want to know whether the stack holds the cleartext, without reverting      | no                  |

A user-decryption test looks like this:

```solidity
(address alice, uint256 aliceKey) = makeAddrAndKey("alice");
// ... the contract ran FHE.allowThis(result) and FHE.allow(result, alice) ...
assertEq(decrypt(myContract.result(), address(myContract), aliceKey), 203);
```

Use `decryptPublic` or `decrypt` to check that the right people can read a value. They revert when the
contract forgot an `FHE.allow` or a `makePubliclyDecryptable`, which is a bug worth catching. Use
`plaintextOf` when only the math matters.

## 6. Running the tests

```sh
forge test
```

No flags or environment variables are needed. By default every test runs against the **in-memory stack**
deployed in the test's own EVM. Nothing needs to be started, funded, or torn down.

Common variations:

```sh
forge test --match-path "test/Counter.t.sol"   # one file
forge test --match-test test_increment         # one test
forge test -vvv                                # show traces, useful when a test fails
```

## 7. Choosing where your tests run

By default, tests use the in-memory stack. To run against a real node, fork it in `setUp`. The rest of the
test (encrypt, call, decrypt) stays the same.

| where                                     | how you fork                                         | FHEVM stack used                             | section |
| ----------------------------------------- | ---------------------------------------------------- | -------------------------------------------- | ------- |
| in memory (default)                       | nothing                                              | cleartext, deployed in the test EVM          | §6      |
| local `anvil`                             | `fhevm.createSelectFork(getFhevmChain("anvil"))`     | cleartext, deployed onto the node if missing | §8      |
| remote node with the cleartext stack      | same, with `ANVIL_RPC_URL` or an alias               | the node's existing cleartext stack          | §9      |
| chain without FHEVM (Arbitrum, Base, ...) | `fhevm.createSelectFork(cleartextChain("arbitrum"))` | cleartext, deployed into the fork            | §10     |
| mainnet, Sepolia                          | `fhevm.createSelectFork(getFhevmChain("mainnet"))`   | the **real** contracts, with cleartext code  | §11     |

Always fork through **`fhevm.createSelectFork`**, not `vm.createSelectFork`. The rule is: fork and read logs
through `fhevm`, and do everything else through `vm`. `fhevm` is a member of the test contract, as `vm` is: a test
that inherits `TestFhevm` needs no import.

## 8. Run on a local `anvil` node

When you point a test at a local node, the cleartext stack is already there. If the node has it, the library
uses it. If not, the library **deploys it on first contact**. You don't deploy or configure anything by hand.

**Step 1: start a node** in a separate terminal:

```sh
anvil
```

**Step 2: fork it in `setUp`.** This is the only change from the in-memory test:

```solidity
function setUp() public override {
    super.setUp();
    fhevm.createSelectFork(getFhevmChain("anvil")); // the stack is ready when this returns
    counter = new Counter();
}
```

**Step 3: run the tests:**

```sh
forge test --match-path "test/Counter.t.sol"
```

**If anvil runs on another port** (for example `anvil --port 8546`), give the URL when you run the tests.
The test doesn't change:

```sh
ANVIL_RPC_URL=http://127.0.0.1:8546 forge test --match-path "test/Counter.t.sol"
```

Or set it once in `foundry.toml` and keep running plain `forge test`:

```toml
[rpc_endpoints]
anvil = "http://127.0.0.1:8546"
```

**What happens on first contact:**

1. The library finds no code at the stack's addresses.
2. It deploys the same cleartext stack the in-memory run uses, with the same deployer and the same addresses.
3. It writes the stack onto the node itself (`anvil_setCode`, `anvil_setStorageAt`, `anvil_setNonce`), so the
   stack stays there after the test ends.

A second test run, a script, or a teammate using the same node then finds the stack and deploys nothing. All
tests that fork the same node share one deployment.

## 9. Run against a remote node that already has the cleartext stack

This works like §8, with a URL in place of `localhost`: a shared development node, a teammate's machine, a staging anvil
in CI. If the stack is already deployed there **at the canonical addresses** (the same deployment used
locally and on a fresh anvil), the library uses it as-is and redeploys nothing.

**Option A: reuse the `anvil` alias** and override its URL:

```solidity
fhevm.createSelectFork(getFhevmChain("anvil"));
```

```sh
ANVIL_RPC_URL=https://your-shared-node:8545 forge test
```

**Option B: give the node its own alias** in `foundry.toml`:

```toml
[rpc_endpoints]
staging = "https://staging-node.internal:8545"
```

```solidity
fhevm.createSelectFork(cleartextChain("staging"));
```

If the remote stack is **not** at the canonical addresses (a custom deployment), register its addresses
explicitly. See [§14](#14-stdfhevmchains-naming-a-chain).

## 10. Run against a chain with no FHEVM protocol (e.g. Arbitrum)

Arbitrum, Base, and many other chains have no FHEVM protocol deployed, so there's no real stack to fork. The
library deploys its own cleartext stack straight into the fork and keeps the fork's real chain id.

**Step 1: fork the chain by alias with `cleartextChain`:**

```solidity
fhevm.createSelectFork(cleartextChain("arbitrum")); // URL from [rpc_endpoints] arbitrum, else ARBITRUM_RPC_URL
```

Why not `getFhevmChain("arbitrum")`? `getFhevmChain` *looks up* a known FHEVM deployment, and Arbitrum has
none. `cleartextChain` *builds* a stack at the canonical cleartext addresses, so the alias only has to
resolve to a URL.

**Step 2: build against the debug config.** A production dApp finds its coprocessor addresses from
`block.chainid`, through `@fhevm/solidity`'s `ZamaConfig`. That table has no entry for Arbitrum (chain
42161), so the dApp's constructor would revert.

To fix this, add a build profile that remaps just that one file to this library's `DebugZamaConfig.sol`,
which knows about the cleartext stack:

```toml
# foundry.toml — NEVER deploy from this profile
[profile.fhevm-debug]
out = "out-fhevm-debug"
remappings = ["@fhevm/solidity/config/ZamaConfig.sol=node_modules/@fhevm/forge/src/config/DebugZamaConfig.sol"]
```

**Step 3: run with that profile:**

```sh
ARBITRUM_RPC_URL=https://arbitrum-one-rpc.publicnode.com FOUNDRY_PROFILE=fhevm-debug forge test --match-path "test/fork/*"
```

Your contract's source doesn't change:

- Under `fhevm-debug`, it deploys with a plain `new`.
- Under the default profile, on the same chain, it reverts, which is correct for a real deployment.
- `DebugZamaConfig` refuses to construct outside Forge, or under any profile other than `fhevm-debug` (keep that
  name), so it can't be deployed by mistake. The profile's own `out` folder keeps its artifacts away from your deploy scripts.
- Mainnet and Sepolia always get the *real* stack, never this one. The library refuses to substitute a mock
  where the real protocol exists.

## 11. Run against mainnet, Sepolia, or any production FHEVM stack

Fork the real chain. The library keeps the real contracts and their storage (the permissions and the handles of the
chain). It registers its own signers and gives the contracts the code of the cleartext stack, so your test can
encrypt, and decrypt what the fork computes.

**Step 1: set an RPC endpoint** in `foundry.toml`:

```toml
[rpc_endpoints]
mainnet = "${MAINNET_RPC_URL}"
```

**Step 2: fork in `setUp`:**

```solidity
fhevm.createSelectFork(getFhevmChain("mainnet"));            // Ethereum mainnet
fhevm.createSelectFork(getFhevmChain("testnet", "sepolia")); // Sepolia
```

**Step 3: run:**

```sh
MAINNET_RPC_URL=https://your-endpoint forge test --match-path "test/fork/*"
```

From here, you encrypt, call, and decrypt exactly as in the in-memory test. The exception is values the
replay never computed, such as a balance that existed before the fork. See §12.

> **Use your own RPC endpoint for a real test suite.** When `foundry.toml` doesn't declare the alias and
> `<ALIAS>_RPC_URL` isn't set, `getFhevmChain(alias)` falls back to a shared public RPC. That's fine for a quick
> experiment, but public RPCs rate-limit fast. A declared alias whose variable isn't set (as `${MAINNET_RPC_URL}`
> above) reverts instead: the library never replaces a declared alias with the built-in endpoint.

**Pin a block** with `fhevm.createSelectFork(chain, blockNumber)`, or `--fork-block-number` (§15). Re-runs are
then served from Forge's on-disk cache instead of the RPC. Once the block is old, the RPC must be an archive node
(§16).

## 12. The `forkUnknown` problem: values the fork never computed

When you fork a real chain, you get the real contracts and their real ciphertexts. But the library only knows
the plaintext of values computed on the fork, **after** you forked. A value that
someone computed before you forked is a real ciphertext with **no known plaintext** in your test.

In a dApp test, it looks like this:

```solidity
interface IConfidentialERC20 {
    function confidentialBalanceOf(address account) external view returns (euint64);
}

function test_readAnExistingHoldersBalance() public {
    fhevm.createSelectFork(getFhevmChain("mainnet"));
    IConfidentialERC20 token = IConfidentialERC20(realTokenAddress);

    euint64 balance = token.confidentialBalanceOf(someExistingHolder);
    plaintextOf(balance); // reverts: only the real coprocessor ever computed this value
}
```

**The fix:** tell the test what you know to be true with `forkUnknown`. You might know it from a block
explorer, from an earlier off-chain decryption, or because it's a wallet you just funded. After that, every
read of that exact handle returns the value you stated.

A self-contained, runnable version, using a made-up handle to stand in for a real ciphertext:

```solidity
import {euint64} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";

contract ForkUnknownTest is TestFhevm {
    function test_forkUnknown() public {
        fhevm.createSelectFork(getFhevmChain("mainnet"));

        // Stands in for a real token's `confidentialBalanceOf(...)`: a well-formed handle that nothing
        // here ever computed, like an existing holder's balance right after you fork.
        euint64 balance = euint64.wrap(bytes32(uint256(1) << 16 | uint256(1)));

        assertFalse(hasPlaintext(balance)); // check without reverting: the value is unknown
        // plaintextOf(balance);           // would revert here

        forkUnknown(balance, uint64(1_000_000));   // "this handle decrypts to 1_000_000"
        assertEq(plaintextOf(balance), 1_000_000); // now it does
    }
}
```

> Only state values you can justify. `forkUnknown` declares ground truth for the test. It isn't a way to make
> an assertion pass.

## 13. HCU metering: limits, and measuring what a call cost

Every FHE operation costs Homomorphic Complexity Units (HCU). The protocol caps HCU at three levels:

- per block,
- per transaction,
- per sequential chain of dependent operations ("depth").

### 13.1 Lifting the caps

```solidity
disableHCUDepthLimit(); // lifts only the depth cap (the per-transaction cap still applies)
disableHCULimits();     // lifts all three caps: block, per-transaction and depth
```

Try `disableHCUDepthLimit()` first. The depth cap is the one a long chain of dependent FHE calls in a single
test trips (a loop of forty `FHE.add`s, for example), and this cheat changes the least. Use
`disableHCULimits()` when your test's *setup*, not the code under test, would otherwise hit a cap.

### 13.2 Measuring HCU

Assert on HCU the way you assert on gas:

```solidity
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";

resetHCU(); // clear the meter right before the call you measure
vm.prank(alice);
counter.increment(v, proof); // the call under test

FhevmHCUMeter memory hcu = lastHCU(); // read AFTER the call

assertLt(hcu.transaction, 20_000_000); // total HCU of the transaction
assertLt(hcu.maxHandle, 5_000_000);    // its deepest chain of dependent operations: what the depth cap checks
```

Things to know:

- **Reset before, read after.** A forge test function runs as one transaction: the meter clears at the first FHE
  operation of the test, then adds up every later call. Call `resetHCU()` right before the call you measure, and
  `lastHCU()` after it.
- **`lastHCU()` needs the metering stack**, which only the library's own deployment carries: the in-memory
  stack, or one it deployed onto a node (§8, §9). A cleartext stack deployed by other means runs the plain,
  non-metering implementation like the real network. There, `lastHCU()` reverts with an explicit error
  instead of returning zero.
- The caps themselves (`getMaxHCUPerTx` and friends) are ordinary getters on the `HCULimit` contract, and you
  can read them on any stack.

## 14. `StdFhevmChains`: naming a chain

Every chain the library forks is described by one struct. It resolves a chain's RPC URL much as forge-std's
`getChain` does: `foundry.toml`, then an environment variable, then a built-in default.

```solidity
getFhevmChain("mainnet");            // one argument: the default group of the alias (see setDefaultFhevmGroup)
getFhevmChain("testnet", "sepolia"); // two arguments: name the group explicitly
cleartextChain("arbitrum");          // a chain with NO real FHEVM protocol: uses the library's own stack
```

**Groups.** A chain can carry more than one FHEVM deployment, each in its own group. The built-in table holds
one per chain; register another with `setFhevmChain` (see "Registering your own chain" below), then name its
group: `getFhevmChain("<group>", "sepolia")`. `getFhevmChain("sepolia")` keeps reading the default group.

**RPC URL lookup.** For an alias like `sepolia`, the URL comes from:

1. the `rpcUrl` of a chain you registered with `setFhevmChain`, when that field isn't empty, else
2. `[rpc_endpoints] sepolia = "..."` in `foundry.toml`, else
3. the `SEPOLIA_RPC_URL` environment variable (`<ALIAS>_RPC_URL`, upper-cased), else
4. a built-in public default, where one exists (for quick experiments only, see §16).

**Registering your own chain**, such as a private network or a remote cleartext deployment at non-canonical
addresses (§9):

```solidity
setFhevmChain("my-chain", FhevmChainData({
    fhevmGroup: "local",
    chainId: 123456,
    rpcUrl: "https://my-chain.internal:8545",
    relayerUrl: "",
    acl: 0x0000000000000000000000000000000000000001,
    fhevmExecutor: 0x0000000000000000000000000000000000000002,
    inputVerifier: 0x0000000000000000000000000000000000000003,
    kmsVerifier: 0x0000000000000000000000000000000000000004,
    protocolConfig: 0x0000000000000000000000000000000000000005,
    kmsGeneration: address(0), // zero on a chain that has none
    decryption: 0x0000000000000000000000000000000000000006,
    inputVerification: 0x0000000000000000000000000000000000000007
}));

fhevm.createSelectFork(getFhevmChain("local", "my-chain"));
```

**Skipping when no network is configured.** Check the variable in `setUp` and return before the fork, then skip
in the test, instead of failing CI:

```solidity
bool internal forked;

function setUp() public override {
    super.setUp();
    if (bytes(vm.envOr("SEPOLIA_RPC_URL", string(""))).length == 0) return; // no Sepolia RPC configured
    fhevm.createSelectFork(getFhevmChain("testnet", "sepolia"));
    forked = true;
}

function test_onSepolia() public {
    vm.skip(!forked);
    // ...
}
```

## 15. Fork mode with `forge test --fork-url`

Instead of forking inside `setUp`, you can have Forge start every test on a fork, before any constructor
runs. The library treats this like a fork made from a URL alone: it resolves the stack at the first call that
names a contract.

```sh
forge test --fork-url https://ethereum-sepolia-rpc.publicnode.com --fork-block-number 11743572 --match-path "test/fork/*"
```

- `--fork-block-number` pins the block. After the first run, state is cached on disk, so re-runs are cheap.
- Don't confuse it with `--block-number`. That flag only changes what `block.number` reports, still forks at
  the latest block, and caches nothing.

Two things to watch for:

- **Chains served by several FHEVM groups** (after you register a second group with `setFhevmChain`). The
  library must know which group to use, so either the test's *first* library call names the dApp
  (`encryptUint32(..., address(dapp), ...)` reads the dApp's own coprocessor config), or the test forks with
  `fhevm.createSelectFork(getFhevmChain("<group>", "sepolia"))` instead of `--fork-url`. Otherwise the call
  reverts as ambiguous.
- **`--fork-url` applies to every test in the run.** Use `--match-path` or `--no-match-path` to keep
  in-memory-only tests out of it.

## 16. Tips: public RPC endpoints and Forge's parallelism

Forge runs test contracts in parallel, and every fork test fetches state over JSON-RPC as it runs. A suite of
fork tests against a public endpoint can quickly hit its rate limit (HTTP `429`). Try these, cheapest first:

1. **Use your own RPC endpoint**, set in `[rpc_endpoints]` in `foundry.toml` or `<ALIAS>_RPC_URL`, instead of
   the shared public default.
2. **Throttle Forge** with `--threads 2`, which caps how many test contracts (and so how many forks) run at
   once.
3. **Pin the block** with `--fork-block-number` or `fhevm.createSelectFork(chain, block)`, only with an archive
   node. After the first run, every storage slot comes from Forge's on-disk cache. A public endpoint serves recent
   blocks only: a pinned block passes on your machine, from the cache, and fails on a fresh CI runner once the
   block is too old.
4. **Clear a bad cache** if you suspect one: `forge cache clean sepolia --blocks 11743572`, or
   `forge test --no-storage-caching` for a single uncached run.

## 17. Troubleshooting

**`Source "forge-std/Vm.sol" not found`.** `forge-std` isn't remapped as exactly `forge-std/`. Fix the
remapping (§2).

**The contract call reverts right after `encryptXXX`.** Either the sender isn't the user the input was
encrypted for, or the contract address doesn't match. Add `vm.prank(user)` before the call, and pass the
address of the contract that calls `FHE.fromExternal`.

**`decryptPublic` reverts.** The contract never called `FHE.makePubliclyDecryptable` on that handle. Fix the
contract, or use `plaintextOf` if you only want to check the math.

**`decrypt(..., user)` reverts.** The contract must call both `FHE.allowThis(handle)` and
`FHE.allow(handle, user)`. Also check that the key or label matches that user.

**`plaintextOf` reverts on a fork.** The value was computed before the fork. See §12.

**A long test hits an HCU limit.** Call `disableHCUDepthLimit()`, or `disableHCULimits()` (§13).

**The dApp constructor reverts on a chain without FHEVM.** Build with the `fhevm-debug` profile (§10).

**An "ambiguous" error on a chain with several groups.** Make the first library call name the dApp, or fork with
`fhevm.createSelectFork(getFhevmChain("<group>", "<alias>"))` instead of `--fork-url` (§15).

**HTTP `429` on fork tests.** You hit a rate limit. See §16.

**VS Code shows `File outside of allowed directories` on `@fhevm/forge/...` imports.** This happens when
`@fhevm/forge` is installed from a local `file:` path. `node_modules/@fhevm/forge` is then a symlink
to a folder outside your project, and the Solidity extension refuses to follow it. Install a copy instead
with `npm install --install-links`, then reload the window. `forge` itself isn't affected.

## 18. Official Zama documentation

This library tests FHEVM contracts. To learn how to write them, read the official Zama documentation:
**[Zama Protocol Solidity guides](https://docs.zama.org/protocol/solidity-guides)**.

The pages that this README relies on:

| topic                                                                                                            | used in this README                                   |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| [Handles](https://docs.zama.org/protocol/solidity-guides/smart-contract/handles)                                 | encrypted values, `forkUnknown` (§12)                 |
| [Encrypted inputs](https://docs.zama.org/protocol/solidity-guides/smart-contract/inputs)                         | `encryptXXX` and `FHE.fromExternal` (§5.1)            |
| [Access Control List](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl)                         | `FHE.allow`, `FHE.allowThis`, `decrypt` (§5.3)        |
| [Public decryption](https://docs.zama.org/protocol/solidity-guides/smart-contract/oracle)                        | `FHE.makePubliclyDecryptable`, `decryptPublic` (§5.3) |
| [Contract addresses](https://docs.zama.org/protocol/solidity-guides/smart-contract/configure/contract_addresses) | `ZamaEthereumConfig`, forked chains (§10, §11)        |
