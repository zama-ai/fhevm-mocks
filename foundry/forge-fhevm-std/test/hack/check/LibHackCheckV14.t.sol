// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {HackCheckStack} from "../../../pkg/src/_private/LibHackCheck.sol";
import {LibHack} from "../../../pkg/src/_private/LibHack.sol";
import {LibForkWrapper} from "../../../pkg/src/_private/LibForkWrapper.sol";
import {
    ACL_ADDRESS,
    FHEVM_EXECUTOR_ADDRESS,
    HCU_LIMIT_ADDRESS,
    INPUT_VERIFIER_ADDRESS,
    KMS_VERIFIER_ADDRESS,
    PROTOCOL_CONFIG_ADDRESS
} from "../../../pkg/src/_host/_internal/LocalHostAddresses.sol";
import {
    FHEVMEXECUTOR_UPGRADE_CREATION_CODE,
    FhevmAddressRole,
    HCULIMIT_UPGRADE_CREATION_CODE,
    KMSVERIFIER_UPGRADE_CREATION_CODE,
    LocalHostUpgrade
} from "../../../pkg/src/_host/_internal/LocalHostBytecode.sol";
import {IInputVerifier} from "../../../pkg/src/_host/_internal/interfaces/IInputVerifier.sol";

import {IOwned, LibHackCheckCases} from "./LibHackCheckCases.sol";

/// THE SELF-CHECK ON v0.14: the in-memory stack made to look like a wrapped live v14 chain. Its `FHEVMExecutor`,
/// `HCULimit` and `KMSVerifier` proxies run the production v14 code, the executor and `HCULimit` are wrapped
/// (`LibForkWrapper`), and its KMS and coprocessor signers are replaced by signers whose keys the library does not
/// hold. The cases are in LibHackCheckCases.sol.
contract LibHackCheckV14Test is LibHackCheckCases {
    bytes32 internal constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    function setUp() public override {
        super.setUp();
        _point(FHEVM_EXECUTOR_ADDRESS, FHEVMEXECUTOR_UPGRADE_CREATION_CODE);
        _point(KMS_VERIFIER_ADDRESS, KMSVERIFIER_UPGRADE_CREATION_CODE);
        _point(HCU_LIMIT_ADDRESS, HCULIMIT_UPGRADE_CREATION_CODE);
        LibForkWrapper.wrapWithCleartext(_roles());

        LibHack.setKmsSigners(PROTOCOL_CONFIG_ADDRESS, _foreignSigners("v14-chain-kms-", 4), 3, 3);
        vm.prank(IOwned(ACL_ADDRESS).owner());
        IInputVerifier(INPUT_VERIFIER_ADDRESS).defineNewContext(_foreignSigners("v14-chain-coprocessor-", 3), 2);
    }

    function _point(address proxy, bytes memory creationCode) private {
        address implementation;
        assembly {
            implementation := create(0, add(creationCode, 0x20), mload(creationCode))
        }
        require(implementation != address(0), "deployment failed");
        vm.store(proxy, IMPLEMENTATION_SLOT, bytes32(uint256(uint160(implementation))));
    }

    function _stack() internal pure override returns (HackCheckStack memory) {
        return HackCheckStack({
            acl: ACL_ADDRESS,
            executor: FHEVM_EXECUTOR_ADDRESS,
            inputVerifier: INPUT_VERIFIER_ADDRESS,
            kmsVerifier: KMS_VERIFIER_ADDRESS,
            hcuLimit: HCU_LIMIT_ADDRESS
        });
    }

    function _protocolConfig() internal pure override returns (address) {
        return PROTOCOL_CONFIG_ADDRESS;
    }

    function _roles() internal pure override returns (address[10] memory r) {
        for (uint256 i = 0; i < r.length; i++) {
            // forge-lint: disable-next-line(unsafe-typecast)
            r[i] = LocalHostUpgrade.canonicalAddress(FhevmAddressRole(uint8(i)));
        }
    }
}
