// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {HackCheckStack} from "../../../pkg/src/_private/LibHackCheck.sol";
import {LibForkWrapper} from "../../../pkg/src/_private/LibForkWrapper.sol";

import {aclAdd, fhevmExecutorAdd, hcuLimitAdd, inputVerifierAdd} from "../nextgen/addresses/FHEVMHostAddresses.sol";
import {NextGenStack} from "../nextgen/NextGenStack.sol";
import {LibHackCheckCases} from "./LibHackCheckCases.sol";

/// THE SELF-CHECK ON THE NEXT GENERATION: `ProtocolConfigBase`, `KMSVerifier`, `ACL`, `FHEVMExecutor` and
/// `InputVerifier` copied verbatim from zama-ai/fhevm main (commit 82b5925e3), with KMS and coprocessor signers whose
/// keys the library does not hold. `HCULimit` (same commit) is deployed too, and the executor and `HCULimit` are
/// wrapped (`LibForkWrapper`). The cases are in LibHackCheckCases.sol.
contract LibHackCheckNextGenTest is LibHackCheckCases {
    address internal protocolConfig;
    address internal kmsVerifier;

    function setUp() public override {
        super.setUp();
        protocolConfig = NextGenStack.deployProtocolConfig();
        kmsVerifier = NextGenStack.deployKmsVerifier(makeAddr("gateway-decryption"), uint64(block.chainid));
        NextGenStack.deployInputPath(
            makeAddr("nextgen-acl-owner"), makeAddr("gateway-input-verification"), uint64(block.chainid)
        );
        NextGenStack.deployHcuLimit();
        LibForkWrapper.wrapWithCleartext(_roles());
    }

    function _stack() internal view override returns (HackCheckStack memory) {
        return HackCheckStack({
            acl: aclAdd,
            executor: fhevmExecutorAdd,
            inputVerifier: inputVerifierAdd,
            kmsVerifier: kmsVerifier,
            hcuLimit: hcuLimitAdd
        });
    }

    function _protocolConfig() internal view override returns (address) {
        return protocolConfig;
    }

    function _roles() internal pure override returns (address[10] memory) {
        return NextGenStack.roles();
    }
}
