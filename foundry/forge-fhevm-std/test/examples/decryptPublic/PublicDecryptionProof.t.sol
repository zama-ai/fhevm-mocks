// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";

// [!region reveal]
/// A sealed bid that anyone can reveal, once the cleartext of the bid comes with a valid KMS proof.
contract SealedBid is ZamaEthereumConfig {
    euint32 public bid;
    uint32 public revealedBid;

    function placeBid(externalEuint32 encryptedBid, bytes calldata inputProof) external {
        bid = FHE.fromExternal(encryptedBid, inputProof);
        FHE.allowThis(bid);
        FHE.makePubliclyDecryptable(bid);
    }

    function reveal(uint32 clearBid, bytes calldata decryptionProof) external {
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = euint32.unwrap(bid);
        // Reverts unless the KMS signed `clearBid` as the cleartext of `bid`.
        FHE.checkSignatures(handles, abi.encode(clearBid), decryptionProof);
        revealedBid = clearBid;
    }
}

contract SealedBidTest is TestFhevm {
    SealedBid internal auction;

    function setUp() public virtual override {
        super.setUp();
        auction = new SealedBid();
        address bidder = makeAddr("bidder");
        (externalEuint32 encryptedBid, bytes memory inputProof) = encryptUint32(1_000, address(auction), bidder);
        vm.prank(bidder);
        auction.placeBid(encryptedBid, inputProof);
    }

    function test_revealWithTheProof() public {
        // What the relayer returns off-chain: the cleartext and the KMS proof.
        (uint32 clearBid, bytes memory decryptionProof) = decryptPublicWithSignatures(auction.bid());

        auction.reveal(clearBid, decryptionProof);

        assertEq(auction.revealedBid(), 1_000);
    }
}

// [!endregion reveal]

/// @notice A forged cleartext, for the `decryptPublicWithSignatures` page: the same setup as above.
contract SealedBidForgedTest is SealedBidTest {
    // [!region forged]
    function test_aForgedCleartextIsRejected() public {
        (uint32 clearBid, bytes memory decryptionProof) = decryptPublicWithSignatures(auction.bid());

        // The proof signs 1000, not 1: FHE.checkSignatures reverts.
        vm.expectRevert();
        auction.reveal(clearBid - 999, decryptionProof);
    }

    // [!endregion forged]
}
