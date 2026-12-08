// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint64} from "encrypted-types/EncryptedTypes.sol";
import {ApiContractBase} from "./ApiContractBase.sol";
import {ApiContractDapp} from "./contracts/ApiContractDapp.sol";

/// API contract cases ([C-11]): HCU readings on the in-memory stack (API spec §8). No fork.
contract ApiContractHcuTest is ApiContractBase {
    ApiContractDapp internal dapp;

    function setUp() public override {
        super.setUp();
        dapp = _deployDapp();
    }

    // M-177 — API spec: §8 `getHCU` (the cost of one handle when this stack computed it)
    function testGetHcuOfAHandleComputedByADappOperationIsNonZero() public {
        euint64 h = _computeSum(dapp, 3, 4);

        assertGt(getHCU(h), 0, "getHCU of a handle this stack computed");
    }

    // M-178 — API spec: §8 `getHCU` (zero means "not from here")
    function testGetHcuOfTheZeroHandleIsZero() public {
        assertEq(getHCU(euint64.wrap(bytes32(0))), 0, "getHCU of the zero handle");
    }

    // M-178 — API spec: §8 `getHCU` (zero means "not from here")
    // The trivially encrypted handle of the row has no stated reading: no assertion, no call.
    function testGetHcuOfANeverComputedHandleIsZero() public {
        euint64 never = _neverComputed(_computeSum(dapp, 3, 4));

        assertEq(getHCU(never), 0, "getHCU of a handle this stack never computed");
    }
}
