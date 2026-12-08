// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {LibForkWrapper} from "../../pkg/src/_private/LibForkWrapper.sol";
import {LibForgeFhevmUpgrade} from "../../pkg/src/_host/LibForgeFhevmUpgrade.sol";
import {
    ACL_ADDRESS,
    FHEVM_EXECUTOR_ADDRESS,
    HCU_LIMIT_ADDRESS
} from "../../pkg/src/_host/_internal/LocalHostAddresses.sol";
import {
    FHEVMEXECUTOR_UPGRADE_CREATION_CODE,
    FhevmAddressRole,
    HCULIMIT_UPGRADE_CREATION_CODE,
    LocalHostUpgrade
} from "../../pkg/src/_host/_internal/LocalHostBytecode.sol";

interface IAllowlistedHcuLimit {
    function setAllowlistActivated(bool activated) external;
    function isAllowlistActivated() external view returns (bool);
}

interface IOwnedAcl {
    function owner() external view returns (address);
}

/// A dapp of the dev's tests: one operation through the executor, charged to this contract by `HCULimit`.
contract OneOperationDapp {
    function compute(address executor) external returns (bytes32) {
        (bool ok, bytes memory ret) =
            executor.call(abi.encodeWithSignature("trivialEncrypt(uint256,uint8)", uint256(1), uint8(0)));
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
        return abi.decode(ret, (bytes32));
    }
}

/// THE HCU ALLOWLIST ON A FORK (PROPOSAL). forge-fhevm-std is a dev tool: the dev computes
/// whatever the chain's allowance, which applies only in real life (owner rule, 2026-12-08). A dev may start
/// without being allowlisted and be admitted later. So the allowlist is always off: the in-memory stack starts with
/// it off, and on a fork both paths switch it off (`LibForkWrapper.wrapWithCleartext`, and
/// `LibForkWrapper.swapWithCleartext`, the default). The real chain is not touched. Doc:
/// docs/guides/where-tests-run/fork-a-public-chain.md, "The HCU allowlist is off".
///
/// Offline: the in-memory stack's executor and `HCULimit` proxies run the production v14 code (v0.14.7, `HCULimit`
/// v0.5.0, the one with the allowlist, as on Ethereum mainnet), with the allowlist switched on, as a chain whose
/// owner turned it on.
contract HcuAllowlistOffTest is TestFhevm {
    bytes32 internal constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    OneOperationDapp internal dapp;

    function setUp() public override {
        super.setUp();
        _point(FHEVM_EXECUTOR_ADDRESS, FHEVMEXECUTOR_UPGRADE_CREATION_CODE);
        _point(HCU_LIMIT_ADDRESS, HCULIMIT_UPGRADE_CREATION_CODE);
        dapp = new OneOperationDapp();
    }

    /// In memory, the allowlist starts off: the stack the library deploys refuses no dapp.
    function test_inMemoryTheAllowlistStartsOff() public {
        assertFalse(IAllowlistedHcuLimit(HCU_LIMIT_ADDRESS).isAllowlistActivated(), "the allowlist starts on");
        assertNotEq(dapp.compute(FHEVM_EXECUTOR_ADDRESS), bytes32(0), "no handle");
    }

    /// The fixture bites: with the allowlist on, the dev's dapp is refused before any wrap.
    function test_withTheAllowlistOnADappThatIsNotAllowlistedIsRefused() public {
        _switchTheAllowlistOn();

        vm.expectRevert(abi.encodeWithSignature("CallerNotAllowlisted(address)", address(dapp)));
        dapp.compute(FHEVM_EXECUTOR_ADDRESS);
    }

    /// After the wrap, the allowlist is off and the same dapp computes.
    function test_theWrapSwitchesTheAllowlistOffAndTheDappComputes() public {
        _switchTheAllowlistOn();

        LibForkWrapper.wrapWithCleartext(_roles());

        assertFalse(IAllowlistedHcuLimit(HCU_LIMIT_ADDRESS).isAllowlistActivated(), "the allowlist is still on");
        assertNotEq(dapp.compute(FHEVM_EXECUTOR_ADDRESS), bytes32(0), "no handle");
    }

    /// THE SWAP ALONE KEEPS THE ALLOWLIST. The cleartext `HCULimit` the swap installs has the allowlist too, and
    /// the proxy keeps its storage: with the allowlist on, the dev's dapp is still refused after the swap.
    function test_theSwapAloneKeepsTheAllowlistOn() public {
        _switchTheAllowlistOn();

        LibForgeFhevmUpgrade.upgradeToCleartext(_roles());

        assertTrue(IAllowlistedHcuLimit(HCU_LIMIT_ADDRESS).isAllowlistActivated(), "the swap switched it off");
        vm.expectRevert(abi.encodeWithSignature("CallerNotAllowlisted(address)", address(dapp)));
        dapp.compute(FHEVM_EXECUTOR_ADDRESS);
    }

    /// The swap path of the library switches the allowlist off after the swap, and the same dapp computes.
    function test_theSwapPathSwitchesTheAllowlistOffAndTheDappComputes() public {
        _switchTheAllowlistOn();

        LibForkWrapper.swapWithCleartext(_roles());

        assertFalse(IAllowlistedHcuLimit(HCU_LIMIT_ADDRESS).isAllowlistActivated(), "the allowlist is still on");
        assertNotEq(dapp.compute(FHEVM_EXECUTOR_ADDRESS), bytes32(0), "no handle");
    }

    /// A chain whose `HCULimit` has no allowlist (before v0.14.7) has nothing to switch off: the setter reverts,
    /// and the wrap goes on as before.
    function test_aChainWithoutTheAllowlistIsWrappedAsBefore() public {
        vm.mockCallRevert(
            HCU_LIMIT_ADDRESS, abi.encodeWithSelector(IAllowlistedHcuLimit.setAllowlistActivated.selector), ""
        );

        LibForkWrapper.wrapWithCleartext(_roles());

        assertNotEq(dapp.compute(FHEVM_EXECUTOR_ADDRESS), bytes32(0), "no handle");
    }

    function _switchTheAllowlistOn() private {
        vm.prank(IOwnedAcl(ACL_ADDRESS).owner());
        IAllowlistedHcuLimit(HCU_LIMIT_ADDRESS).setAllowlistActivated(true);
        assertTrue(IAllowlistedHcuLimit(HCU_LIMIT_ADDRESS).isAllowlistActivated(), "fixture: the allowlist is off");
    }

    function _point(address proxy, bytes memory creationCode) private {
        address implementation;
        assembly {
            implementation := create(0, add(creationCode, 0x20), mload(creationCode))
        }
        require(implementation != address(0), "deployment failed");
        vm.store(proxy, IMPLEMENTATION_SLOT, bytes32(uint256(uint160(implementation))));
    }

    function _roles() private pure returns (address[10] memory r) {
        for (uint256 i = 0; i < r.length; i++) {
            // forge-lint: disable-next-line(unsafe-typecast)
            r[i] = LocalHostUpgrade.canonicalAddress(FhevmAddressRole(uint8(i)));
        }
    }
}
