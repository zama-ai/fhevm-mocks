// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {ApiContractBase} from "./ApiContractBase.sol";
import {ApiContractSenderRecorder} from "./contracts/ApiContractSenderRecorder.sol";

/// API contract cases ([C-11]): a call to `fhevm` (and every SDK function) is a real call frame and consumes a
/// pending `vm.prank` (API spec §2).
contract ApiContractPrankTest is ApiContractBase {
    ApiContractSenderRecorder internal recorder;

    function setUp() public override {
        super.setUp();
        recorder = new ApiContractSenderRecorder();
    }

    // M-146 — API spec: §2 (prank consumption; "keep it out of argument position")
    function testEncryptInArgumentPositionConsumesThePrankSoDappSeesTheTestContract() public {
        address dapp = address(recorder);
        address prankedUser = user;

        vm.prank(prankedUser);
        recorder.recordHandle(encryptValue(tvUint64(1), dapp, prankedUser).externalEuint64At(0));

        assertEq(recorder.lastSender(), address(this), "the SDK call in argument position consumes the prank");
    }

    // M-147 — API spec: §2 (SDK call first, then the prank, then the dApp call)
    function testEncryptBeforeThePrankSoDappSeesTheUser() public {
        (externalEuint64 enc, bytes memory proof) = encryptUint64(1, address(recorder), user);

        vm.prank(user);
        recorder.record(enc, proof);

        assertEq(recorder.lastSender(), user, "msg.sender of the dApp call");
    }

    // M-148 — API spec: §2 (a call to `fhevm` consumes a pending `vm.prank`)
    function testFhevmProtocolBetweenPrankAndDappCallConsumesThePrank() public {
        vm.prank(user);
        fhevm.protocol();
        recorder.touch();

        assertEq(recorder.lastSender(), address(this), "fhevm.protocol() consumes the prank");
    }
}
