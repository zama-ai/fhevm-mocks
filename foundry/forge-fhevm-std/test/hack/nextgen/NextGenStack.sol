// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

import {
    aclAdd,
    fhevmExecutorAdd,
    hcuLimitAdd,
    inputVerifierAdd,
    pauserSetAdd,
    protocolConfigAdd
} from "./addresses/FHEVMHostAddresses.sol";
import {ACL} from "./contracts/ACL.sol";
import {FHEVMExecutor} from "./contracts/FHEVMExecutor.sol";
import {HCULimit} from "./contracts/HCULimit.sol";
import {InputVerifier} from "./contracts/InputVerifier.sol";
import {KMSVerifier} from "./contracts/KMSVerifier.sol";
import {KmsNode, KmsThresholds} from "./contracts/shared/Structs.sol";
import {NextGenProtocolConfig} from "./NextGenProtocolConfig.sol";

/// THE NEXT-GENERATION KMS PAIR, deployed the way a chain has it: `ProtocolConfig` at the address that
/// `KMSVerifier` has compiled in (`protocolConfigAdd`), seeded with an active context of four KMS nodes whose
/// keys nobody here holds; `KMSVerifier` behind a proxy, initialized from an empty proxy with its EIP-712 domain.
library NextGenStack {
    Vm private constant VM = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    /// OpenZeppelin 5 `Initializable` namespace: `_initialized` in the low 64 bits.
    bytes32 private constant INITIALIZABLE_STORAGE = 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00;

    /// ERC-1967 implementation slot.
    bytes32 private constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;
    /// OpenZeppelin 5 `Ownable` namespace: `_owner`.
    bytes32 private constant OWNABLE_STORAGE = 0x9016d09d72d40fdae2fd8ceac6b6234c7706214fd39c1cd1e609a0528c199300;

    /// The chain's coprocessors: three signers, threshold 2.
    uint256 internal constant CHAIN_COPROCESSOR_COUNT = 3;
    uint256 internal constant CHAIN_COPROCESSOR_THRESHOLD = 2;
    uint256 private constant CHAIN_COPROCESSOR_KEY_BASE = 0xC000;

    uint256 internal constant CONTEXT_ID = 7;
    uint256 internal constant EPOCH_ID = 3;

    function deployProtocolConfig() internal returns (address) {
        VM.etch(protocolConfigAdd, address(new NextGenProtocolConfig()).code);
        KmsNode[] memory nodes = new KmsNode[](4);
        for (uint256 i = 0; i < nodes.length; i++) {
            nodes[i] = KmsNode({
                txSenderAddress: VM.addr(0xA000 + i), signerAddress: VM.addr(0xB000 + i), ipAddress: "", storageUrl: ""
            });
        }
        NextGenProtocolConfig(protocolConfigAdd)
            .seed(
                CONTEXT_ID, EPOCH_ID, nodes, KmsThresholds({publicDecryption: 3, userDecryption: 3, kmsGen: 3, mpc: 1})
            );
        return protocolConfigAdd;
    }

    /// A fresh deployment goes through an empty proxy, which leaves the initialized version at 1;
    /// `initializeFromEmptyProxy` requires exactly that. The store stands in for the empty-proxy step.
    function deployKmsVerifier(address verifyingContractSource, uint64 chainIdSource) internal returns (address) {
        address proxy = address(new ERC1967Proxy(address(new KMSVerifier()), ""));
        VM.store(proxy, INITIALIZABLE_STORAGE, bytes32(uint256(1)));
        KMSVerifier(proxy).initializeFromEmptyProxy(verifyingContractSource, chainIdSource);
        return proxy;
    }

    /// The private key of the chain's coprocessor `i`. A live chain's keys are out of reach; these exist so that a
    /// test can show that a proof the chain's own signers sign no longer passes after the swap.
    function chainCoprocessorKey(uint256 i) internal pure returns (uint256) {
        return CHAIN_COPROCESSOR_KEY_BASE + i;
    }

    function chainCoprocessorSigners() internal pure returns (address[] memory signers) {
        signers = new address[](CHAIN_COPROCESSOR_COUNT);
        for (uint256 i = 0; i < signers.length; i++) {
            signers[i] = VM.addr(chainCoprocessorKey(i));
        }
    }

    /// THE NEXT-GENERATION INPUT PATH, at the addresses the copied contracts have compiled in: `ACL` (owned by
    /// `aclOwner`, unpaused), `FHEVMExecutor`, and `InputVerifier` with the chain's coprocessors and EIP-712 domain.
    /// Each sits behind a proxy and is initialized as a deployment does it, from an empty proxy.
    function deployInputPath(address aclOwner, address verifyingContractSource, uint64 chainIdSource) internal {
        _proxyAt(aclAdd, address(new ACL()));
        // `EmptyUUPSProxyACL` sets the owner before the upgrade; `initializeFromEmptyProxy` keeps it.
        VM.store(aclAdd, OWNABLE_STORAGE, bytes32(uint256(uint160(aclOwner))));
        VM.store(aclAdd, INITIALIZABLE_STORAGE, bytes32(uint256(1)));
        ACL(aclAdd).initializeFromEmptyProxy();

        _proxyAt(fhevmExecutorAdd, address(new FHEVMExecutor()));
        VM.store(fhevmExecutorAdd, INITIALIZABLE_STORAGE, bytes32(uint256(1)));
        FHEVMExecutor(fhevmExecutorAdd).initializeFromEmptyProxy();

        _proxyAt(inputVerifierAdd, address(new InputVerifier()));
        VM.store(inputVerifierAdd, INITIALIZABLE_STORAGE, bytes32(uint256(1)));
        VM.prank(aclOwner);
        InputVerifier(inputVerifierAdd)
            .initializeFromEmptyProxy(
                verifyingContractSource, chainIdSource, chainCoprocessorSigners(), CHAIN_COPROCESSOR_THRESHOLD
            );
    }

    /// The next-generation `HCULimit` at `hcuLimitAdd`, which the executor charges every operation to, with the
    /// limits of the local stack.
    function deployHcuLimit() internal {
        _proxyAt(hcuLimitAdd, address(new HCULimit()));
        VM.store(hcuLimitAdd, INITIALIZABLE_STORAGE, bytes32(uint256(1)));
        HCULimit(hcuLimitAdd).initializeFromEmptyProxy(type(uint48).max, 5_000_000, 20_000_000);
    }

    /// The addresses of the next-generation host, by `FhevmAddressRole` position; the roles it has no contract for
    /// are left zero, so that a patch that needs one fails by name.
    function roles() internal pure returns (address[10] memory r) {
        r[0] = aclAdd; // ACL
        r[1] = fhevmExecutorAdd; // FHEVMExecutor
        r[3] = inputVerifierAdd; // InputVerifier
        r[4] = hcuLimitAdd; // HCULimit
        r[5] = protocolConfigAdd; // ProtocolConfig
        r[7] = pauserSetAdd; // PauserSet
    }

    /// A proxy at a fixed address: the runtime code of an `ERC1967Proxy` (no immutables), and its implementation slot.
    function _proxyAt(address at, address implementation) private {
        VM.etch(at, address(new ERC1967Proxy(implementation, "")).code);
        VM.store(at, IMPLEMENTATION_SLOT, bytes32(uint256(uint160(implementation))));
    }
}
